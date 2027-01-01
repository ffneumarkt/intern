package migrations_test

import (
	"testing"

	"github.com/pocketbase/pocketbase/core"

	"github.com/ffneumarkt/intern/backend/internal/testenv"
)

func TestCheckTypesTakeOnlyKnownProcedures(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	for procedure, valid := range map[string]bool{"": true, "mask": true, "bulk": true, "regulator": true, "other": false} {
		err := save(t, app, "check_types", map[string]any{
			"category": w.CategoryA.Id, "name": "Prüfung " + procedure, "interval_months": 12, "procedure": procedure,
		})
		if (err == nil) != valid {
			t.Errorf("procedure %q: err %v", procedure, err)
		}
	}
}

// A check type that asked for the mask readings keeps doing so, in both directions.
func TestProcedureMigrationKeepsTheMaskTest(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	w.CheckTypeA.Set("procedure", "mask")
	if err := app.Save(w.CheckTypeA); err != nil {
		t.Fatal(err)
	}

	runner := core.NewMigrationsRunner(app, core.AppMigrations)
	if _, err := runner.Down(migrationsFrom(t, "1793380027_check_procedure.go")); err != nil {
		t.Fatal(err)
	}
	old, err := app.FindRecordById("check_types", w.CheckTypeA.Id)
	if err != nil {
		t.Fatal(err)
	}
	if !old.GetBool("measurements") {
		t.Fatal("reverting lost the measurements switch")
	}

	if _, err := runner.Up(); err != nil {
		t.Fatal(err)
	}
	migrated, err := app.FindRecordById("check_types", w.CheckTypeA.Id)
	if err != nil {
		t.Fatal(err)
	}
	if got := migrated.GetString("procedure"); got != "mask" {
		t.Fatalf("procedure = %q, want mask", got)
	}
}
