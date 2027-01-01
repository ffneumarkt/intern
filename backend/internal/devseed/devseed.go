// Package devseed fills an empty database with sample data for local development. It is only
// reachable through cmd/seed, which is not part of the image.
package devseed

import (
	"errors"
	"fmt"
	"github.com/ffneumarkt/intern/backend/internal/admin"
	"github.com/ffneumarkt/intern/backend/internal/material"
	"time"

	"github.com/pocketbase/pocketbase/core"
)

// Password is the password of all seeded users.
const Password = "intern-dev-1234"

// ErrAlreadySeeded is returned when the database already holds categories.
var ErrAlreadySeeded = errors.New("database already has categories")

const dateFormat = "2006-01-02"

type seeder struct {
	app     core.App
	today   time.Time
	checker *core.Record
	err     error
}

// Seed creates users of each level, two categories and items in every due state relative to
// today. It needs the record hooks bound, because status changes come from the checks.
func Seed(app core.App, today time.Time) error {
	count, err := app.CountRecords("categories")
	if err != nil {
		return err
	}
	if count > 0 {
		return ErrAlreadySeeded
	}
	return app.RunInTransaction(func(tx core.App) error {
		s := &seeder{app: tx, today: today}
		s.run()
		return s.err
	})
}

func (s *seeder) run() {
	masks := s.create("categories", map[string]any{
		"name": "Atemschutzmasken", "max_service_life_years": 15, "variants": material.MaskVariants(),
		"care_steps": material.MaskCareSteps(),
	})
	regulators := s.create("categories", map[string]any{"name": "Lungenautomaten"})
	plates := s.create("categories", map[string]any{"name": "Trägerplatten"})

	s.user("keine", "Keine Berechtigung", "")
	s.user("verwendung", "Stationsrechner", "use", masks, regulators, plates)
	s.user("pruefung", "Prüfer", "check", masks, regulators, plates)
	s.checker = s.user("verwaltung", "Verwalter", "manage", masks, regulators, plates)
	// The dev manager administers the app, so the admin screens can be tried with make seed.
	for _, area := range admin.Areas {
		s.create("admin_rights", map[string]any{"user": s.id(s.checker), "area": area})
	}

	maskCheck := s.create("check_types", map[string]any{"category": s.id(masks), "name": "Maskenprüfung",
		"interval_months": 12, "after_use": true, "is_default": true, "procedure": "mask"})
	fiveYear := s.create("check_types", map[string]any{"category": s.id(masks), "name": "5-Jahres-Prüfung",
		"interval_months": 60, "also_satisfies": []string{s.id(maskCheck)}})
	regulatorCheck := s.create("check_types", map[string]any{"category": s.id(regulators), "name": "Jahresprüfung",
		"interval_months": 12, "after_use": true, "procedure": "regulator"})
	plateCheck := s.create("check_types", map[string]any{"category": s.id(plates), "name": "Dynamische Hochdruckdichtprüfung",
		"interval_months": 12, "is_default": true, "procedure": "bulk"})

	// The migration created the workshop; the trucks are added here.
	workshop, err := s.app.FindFirstRecordByData("locations", "is_default", true)
	if err != nil {
		s.err = err
		return
	}
	rlf := s.create("locations", map[string]any{"name": "RLF"})
	last := s.create("locations", map[string]any{"name": "LAST"})
	if s.err != nil {
		return
	}
	if s.err = material.SaveOrder(s.app, "locations", []string{last.Id, rlf.Id, workshop.Id}); s.err != nil {
		return
	}

	// Each mask is due dueIn days from today and is at place; the older five year check does not affect that.
	mask := func(number, variant string, dueIn int, place *core.Record) *core.Record {
		item := s.create("items", map[string]any{
			"category": s.id(masks), "name": "Maske " + number, "variant": variant, "serial": "DR-4711-" + number, "barcode": "M-0" + number,
			"manufactured_on": s.day(-5, 0), "status": "active", "location": s.id(place),
		})
		s.check(item, fiveYear, s.day(-2, 0), "passed", "")
		s.check(item, maskCheck, s.day(-1, dueIn), "passed", "")
		return item
	}
	overdue := mask("01", material.Variant5Point, -9, workshop)
	mask("02", material.Variant2Point, 0, last)
	mask("03", material.Variant5Point, 10, rlf)
	mask("04", material.Variant2Point, 228, rlf)
	defective := mask("05", material.Variant5Point, -3, workshop)
	s.check(defective, maskCheck, s.day(0, -3), "defect", "Ausatemventil undicht")
	s.check(mask("06", material.Variant2Point, 30, workshop), maskCheck, s.day(0, -30), "retired", "Lebensdauer erreicht")
	// Overdue but still on the RLF: Bestand warns that it must not be used.
	mask("07", material.Variant5Point, -2, rlf)
	dirty := mask("08", material.Variant2Point, 100, rlf)

	// Example per-location mask targets (RLF: 7 per mount type, LAST: 3 per mount type).
	for _, g := range []struct {
		loc    *core.Record
		target int
	}{
		{rlf, 7},
		{last, 3},
	} {
		for _, variant := range material.MaskVariants() {
			s.create("stock_goals", map[string]any{
				"category": s.id(masks), "location": s.id(g.loc), "variant": variant, "target": g.target,
			})
		}
	}

	s.create("uses", map[string]any{"item": s.id(overdue), "date": s.day(0, -9), "kind": "operation",
		"recorded_by_name": "Stationsrechner", "note": "Brand Wohnhaus", "created_by": s.id(s.checker)})
	// Used today and not washed yet: it waits for its care steps.
	s.create("uses", map[string]any{"item": s.id(dirty), "date": s.day(0, 0), "kind": "exercise",
		"recorded_by_name": "Stationsrechner", "created_by": s.id(s.checker)})

	regulator := s.create("items", map[string]any{"category": s.id(regulators), "name": "LA 01", "barcode": "L-001", "status": "active", "location": s.id(rlf)})
	s.check(regulator, regulatorCheck, s.day(-1, 6), "passed", "")

	// An outside company checks the plates of all trucks together.
	for number, place := range map[string]*core.Record{"01": rlf, "02": rlf, "03": last} {
		plate := s.create("items", map[string]any{"category": s.id(plates), "name": "Trägerplatte " + number, "barcode": "T-0" + number,
			"status": "active", "location": s.id(place)})
		s.check(plate, plateCheck, s.day(-1, 120), "passed", "")
	}
}

func (s *seeder) day(years, days int) string {
	return s.today.AddDate(years, 0, days).Format(dateFormat)
}

func (s *seeder) id(record *core.Record) string {
	if record == nil {
		return ""
	}
	return record.Id
}

func (s *seeder) create(collection string, data map[string]any) *core.Record {
	if s.err != nil {
		return nil
	}
	c, err := s.app.FindCollectionByNameOrId(collection)
	if err != nil {
		s.err = err
		return nil
	}
	record := core.NewRecord(c)
	record.Load(data)
	if err := s.app.Save(record); err != nil {
		s.err = fmt.Errorf("create %s: %w", collection, err)
		return nil
	}
	return record
}

func (s *seeder) user(login, name, level string, categories ...*core.Record) *core.Record {
	user := s.create("users", map[string]any{"email": login + "@ffneumarkt.local", "name": name, "password": Password})
	for _, category := range categories {
		s.create("permissions", map[string]any{"user": s.id(user), "category": s.id(category), "level": level})
	}
	return user
}

func (s *seeder) check(item, checkType *core.Record, date, result, note string) {
	s.create("checks", map[string]any{"item": s.id(item), "check_type": s.id(checkType), "date": date,
		"result": result, "performed_by": s.id(s.checker), "note": note})
}
