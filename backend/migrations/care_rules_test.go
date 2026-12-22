package migrations_test

import (
	"fmt"
	"slices"
	"testing"

	"github.com/pocketbase/pocketbase/core"

	"github.com/ffneumarkt/intern/backend/internal/material"
	"github.com/ffneumarkt/intern/backend/internal/testenv"
)

func careBody(item, user *core.Record, step string) string {
	return fmt.Sprintf(`{"item":%q,"step":%q,"date":"2026-10-01","done_by":%q}`, item.Id, step, user.Id)
}

func TestCareRules(t *testing.T) {
	e := newRulesEnv(t)
	w := e.w
	for _, c := range []*core.Record{w.CategoryA, w.CategoryB} {
		c.Set("care_steps", material.MaskCareSteps())
		if err := e.app.Save(c); err != nil {
			t.Fatal(err)
		}
	}
	list := records("care")

	e.run(t, "use level records care in its category", request{as: w.Use, method: "POST", url: list, body: careBody(w.ItemA, w.Use, "waschen"), status: 200, contains: []string{`"step_done":"Gewaschen"`}})
	e.run(t, "no care in another category", request{as: w.Use, method: "POST", url: list, body: careBody(w.ItemB, w.Use, "waschen"), status: 400})
	e.run(t, "no care in another name", request{as: w.Use, method: "POST", url: list, body: careBody(w.ItemA, w.Check, "waschen"), status: 400})
	e.run(t, "anonymous cannot record care", request{method: "POST", url: list, body: careBody(w.ItemA, w.Use, "waschen"), status: 400})
	e.run(t, "no unknown step", request{as: w.Use, method: "POST", url: list, body: careBody(w.ItemA, w.Use, "gone"), status: 400})
	e.run(t, "no wait step", request{as: w.Use, method: "POST", url: list, body: careBody(w.ItemA, w.Use, "trocknen"), status: 400})
	future := fmt.Sprintf(`{"item":%q,"step":"waschen","date":"2999-01-01","done_by":%q}`, w.ItemA.Id, w.Use.Id)
	e.run(t, "no future date", request{as: w.Use, method: "POST", url: list, body: future, status: 400})

	e.run(t, "use level reads care of its category", request{as: w.Use, method: "GET", url: list, status: 200, contains: []string{w.ItemA.Id}})
	e.run(t, "no permission reads none", request{as: w.None, method: "GET", url: list, status: 200, lacks: []string{w.ItemA.Id}})

	entries, err := e.app.FindAllRecords("care")
	if err != nil || len(entries) != 1 {
		t.Fatalf("care = %v, %v; want one", entries, err)
	}
	e.run(t, "no update", request{as: w.Manage, method: "PATCH", url: record("care", entries[0].Id), body: `{"step":"x"}`, status: 403})
	e.run(t, "no delete", request{as: w.Manage, method: "DELETE", url: record("care", entries[0].Id), status: 403})
	if err := e.app.Delete(w.ItemA); err == nil {
		t.Fatal("an item with care history was deleted")
	}

	w.ItemA.Set("status", "retired")
	if err := e.app.Save(w.ItemA); err != nil {
		t.Fatal(err)
	}
	e.run(t, "no care of a retired item", request{as: w.Use, method: "POST", url: list, body: careBody(w.ItemA, w.Use, "waschen"), status: 400})
}

func TestMasksGetCareStepsOnMigration(t *testing.T) {
	app := testenv.New(t)
	runner := core.NewMigrationsRunner(app, core.AppMigrations)
	if _, err := runner.Down(migrationsFrom(t, "1793380020_care_steps.go")); err != nil {
		t.Fatalf("down: %v", err)
	}
	masks := testenv.Create(t, app, "categories", map[string]any{"name": "Atemschutzmasken"})
	other := testenv.Create(t, app, "categories", map[string]any{"name": "Flaschen"})
	if _, err := runner.Up(); err != nil {
		t.Fatalf("up: %v", err)
	}

	got, err := app.FindRecordById("categories", masks.Id)
	if err != nil {
		t.Fatal(err)
	}
	if steps := material.CareSteps(got); !slices.Equal(steps, material.MaskCareSteps()) {
		t.Fatalf("masks steps = %+v", steps)
	}
	got, err = app.FindRecordById("categories", other.Id)
	if err != nil {
		t.Fatal(err)
	}
	if steps := material.CareSteps(got); len(steps) != 0 {
		t.Fatalf("other steps = %+v", steps)
	}
}
