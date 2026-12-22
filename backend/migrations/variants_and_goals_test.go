package migrations_test

import (
	"slices"
	"testing"

	"github.com/pocketbase/pocketbase/core"

	"github.com/ffneumarkt/intern/backend/internal/material"
	"github.com/ffneumarkt/intern/backend/internal/testenv"
)

func TestVariantsAndStockGoalRules(t *testing.T) {
	e := newRulesEnv(t)
	w := e.w
	rlf := testenv.Create(t, e.app, "locations", map[string]any{"name": "RLF"})

	// Categories store an optional list of named variants; an empty name is refused.
	w.CategoryA.Set("variants", []string{""})
	if err := e.app.Save(w.CategoryA); err == nil {
		t.Fatal("category accepted an empty variant name")
	}

	// While CategoryA has no variants, setting a variant on an item or stock goal is rejected.
	e.run(t, "rejects variant on category without variants", request{
		as: w.Manage, method: "PATCH", url: record("items", w.ItemA.Id),
		body: `{"variant":"5-Punkt"}`, status: 400,
	})

	w.CategoryA.Set("variants", material.MaskVariants())
	if err := e.app.Save(w.CategoryA); err != nil {
		t.Fatal(err)
	}
	reloaded, err := e.app.FindRecordById("categories", w.CategoryA.Id)
	if err != nil {
		t.Fatal(err)
	}
	if got := reloaded.GetStringSlice("variants"); !slices.Equal(got, material.MaskVariants()) {
		t.Fatalf("variants = %v", got)
	}

	// Items accept only the variants their category lists, and check-level retiring cannot change it.
	e.run(t, "rejects free text variant on item", request{
		as: w.Manage, method: "PATCH", url: record("items", w.ItemA.Id),
		body: `{"variant":"Freitext"}`, status: 400,
	})
	e.run(t, "manage sets item variant", request{
		as: w.Manage, method: "PATCH", url: record("items", w.ItemA.Id),
		body: `{"variant":"5-Punkt"}`, status: 200, contains: []string{`"variant":"5-Punkt"`},
	})
	e.run(t, "check cannot change variant while retiring", request{
		as: w.Check, method: "PATCH", url: record("items", w.ItemA.Id),
		body: `{"status":"retired","variant":"2-Punkt"}`, status: 404,
	})

	// Stock goals: readable by any permitted member of the category, writable only by manage, category variants only.
	goalsURL := records("stock_goals")
	bodyA := `{"category":"` + w.CategoryA.Id + `","location":"` + rlf.Id + `","variant":"5-Punkt","target":7}`
	bodyA2 := `{"category":"` + w.CategoryA.Id + `","location":"` + rlf.Id + `","variant":"2-Punkt","target":7}`
	e.run(t, "rejects free text variant on stock goal", request{
		as: w.Manage, method: "POST", url: goalsURL,
		body: `{"category":"` + w.CategoryA.Id + `","location":"` + rlf.Id + `","variant":"Freitext","target":7}`, status: 400,
	})
	e.run(t, "rejects empty variant on stock goal", request{
		as: w.Manage, method: "POST", url: goalsURL,
		body: `{"category":"` + w.CategoryA.Id + `","location":"` + rlf.Id + `","variant":"","target":7}`, status: 400,
	})
	e.run(t, "use cannot create goal", request{as: w.Use, method: "POST", url: goalsURL, body: bodyA, status: 400})
	e.run(t, "check cannot create goal", request{as: w.Check, method: "POST", url: goalsURL, body: bodyA, status: 400})
	e.run(t, "manage cannot create negative goal", request{
		as: w.Manage, method: "POST", url: goalsURL,
		body: `{"category":"` + w.CategoryA.Id + `","location":"` + rlf.Id + `","variant":"5-Punkt","target":-1}`, status: 400,
	})
	e.run(t, "manage creates 5-Punkt goal", request{
		as: w.Manage, method: "POST", url: goalsURL, body: bodyA, status: 200, contains: []string{`"target":7`},
	})
	e.run(t, "manage creates 2-Punkt goal at same location", request{
		as: w.Manage, method: "POST", url: goalsURL, body: bodyA2, status: 200, contains: []string{`"variant":"2-Punkt"`},
	})
	e.run(t, "duplicate category+location+variant rejected", request{
		as: w.Manage, method: "POST", url: goalsURL, body: bodyA, status: 400,
	})

	// Visibility follows category permissions.
	e.run(t, "use reads own category goal", request{
		as: w.Use, method: "GET", url: goalsURL, status: 200, contains: []string{`"variant":"5-Punkt"`, `"target":7`},
	})
	e.run(t, "user without category sees no goals", request{
		as: w.None, method: "GET", url: goalsURL, status: 200, lacks: []string{`"5-Punkt"`},
	})

	goal, err := e.app.FindFirstRecordByData("stock_goals", "variant", "5-Punkt")
	if err != nil {
		t.Fatal(err)
	}
	e.run(t, "manage updates target", request{
		as: w.Manage, method: "PATCH", url: record("stock_goals", goal.Id), body: `{"target":5}`, status: 200, contains: []string{`"target":5`},
	})
	e.run(t, "manage cannot reassign category on update", request{
		as: w.Manage, method: "PATCH", url: record("stock_goals", goal.Id), body: `{"category":"` + w.CategoryB.Id + `"}`, status: 404,
	})
	e.run(t, "use cannot update goal", request{
		as: w.Use, method: "PATCH", url: record("stock_goals", goal.Id), body: `{"target":1}`, status: 404,
	})
	e.run(t, "use cannot delete goal", request{
		as: w.Use, method: "DELETE", url: record("stock_goals", goal.Id), status: 404,
	})
	e.run(t, "manage deletes goal", request{
		as: w.Manage, method: "DELETE", url: record("stock_goals", goal.Id), status: 204,
	})
}

func TestVariantsAndGoalsMigrationBackfillsAtemschutzmasken(t *testing.T) {
	app := testenv.New(t)
	runner := core.NewMigrationsRunner(app, core.AppMigrations)
	// Back to before this migration, past every later one.
	if _, err := runner.Down(migrationsFrom(t, "1793380015_variants_and_goals.go")); err != nil {
		t.Fatalf("down: %v", err)
	}
	masks := testenv.Create(t, app, "categories", map[string]any{"name": "Atemschutzmasken"})
	other := testenv.Create(t, app, "categories", map[string]any{"name": "Flaschen"})

	if _, err := runner.Up(); err != nil {
		t.Fatalf("up: %v", err)
	}

	reloadedMasks, err := app.FindRecordById("categories", masks.Id)
	if err != nil {
		t.Fatal(err)
	}
	if got := reloadedMasks.GetStringSlice("variants"); !slices.Equal(got, material.MaskVariants()) {
		t.Fatalf("Atemschutzmasken variants = %v, want %v", got, material.MaskVariants())
	}
	reloadedOther, err := app.FindRecordById("categories", other.Id)
	if err != nil {
		t.Fatal(err)
	}
	if got := reloadedOther.GetStringSlice("variants"); len(got) != 0 {
		t.Fatalf("Flaschen variants = %v, want empty", got)
	}
}

// migrationsFrom counts the registered migrations from file on, to revert exactly to before it.
func migrationsFrom(t *testing.T, file string) int {
	t.Helper()
	for i, m := range core.AppMigrations.Items() {
		if m.File == file {
			return len(core.AppMigrations.Items()) - i
		}
	}
	t.Fatalf("migration %s is not registered", file)
	return 0
}
