package migrations_test

import (
	"testing"

	"github.com/pocketbase/pocketbase/core"

	"github.com/ffneumarkt/intern/backend/internal/testenv"
)

func TestChecksStoreNamedReadings(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	err := save(t, app, "checks", map[string]any{
		"item": w.ItemA.Id, "check_type": w.CheckTypeA.Id, "date": "2026-11-24", "result": "passed",
		"performed_by": w.Use.Id, "readings": map[string]any{"lowEnd": 7.1, "mediumEnd": 0, "staticStart": 2.5, "staticEnd": 2.4},
	})
	if err != nil {
		t.Fatal(err)
	}
	checks, err := app.FindAllRecords("checks")
	if err != nil || len(checks) != 1 {
		t.Fatalf("%d checks, err %v", len(checks), err)
	}
	var readings map[string]float64
	if err := checks[0].UnmarshalJSONField("readings", &readings); err != nil {
		t.Fatal(err)
	}
	if value, ok := readings["mediumEnd"]; !ok || value != 0 || readings["lowEnd"] != 7.1 {
		t.Fatalf("readings = %v", readings)
	}
}

// Only the yearly check of the Lungenautomaten gets the guided test, and only when it has no other procedure.
func TestRegulatorsGetTheirTestOnMigration(t *testing.T) {
	app := testenv.New(t)
	runner := core.NewMigrationsRunner(app, core.AppMigrations)
	if _, err := runner.Down(migrationsFrom(t, "1793380028_regulator_check.go")); err != nil {
		t.Fatal(err)
	}
	regulators := testenv.Create(t, app, "categories", map[string]any{"name": "Lungenautomaten"})
	other := testenv.Create(t, app, "categories", map[string]any{"name": "Flaschen"})
	want := map[string]string{}
	for _, c := range []struct {
		category        *core.Record
		name, procedure string
	}{{regulators, "Jahresprüfung", "regulator"}, {regulators, "Sichtprüfung", ""}, {other, "Jahresprüfung", ""}} {
		r := testenv.Create(t, app, "check_types", map[string]any{"category": c.category.Id, "name": c.name, "interval_months": 12})
		want[r.Id] = c.procedure
	}
	if _, err := runner.Up(); err != nil {
		t.Fatal(err)
	}
	for id, procedure := range want {
		r, err := app.FindRecordById("check_types", id)
		if err != nil {
			t.Fatal(err)
		}
		if got := r.GetString("procedure"); got != procedure {
			t.Errorf("%s: procedure = %q, want %q", r.GetString("name"), got, procedure)
		}
	}
}
