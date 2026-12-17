package migrations_test

import (
	"testing"

	"github.com/pocketbase/pocketbase/core"

	"github.com/ffneumarkt/intern/backend/internal/material"
	"github.com/ffneumarkt/intern/backend/internal/testenv"
)

// The step from fixed mask variants to free-text variants keeps what is stored, in both directions.
func TestFreeVariantsMigrationKeepsData(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	rlf := testenv.Create(t, app, "locations", map[string]any{"name": "RLF"})
	w.CategoryA.Set("variants", material.MaskVariants())
	if err := app.Save(w.CategoryA); err != nil {
		t.Fatal(err)
	}
	w.ItemA.Set("variant", material.Variant2Point)
	if err := app.Save(w.ItemA); err != nil {
		t.Fatal(err)
	}
	goal := testenv.Create(t, app, "stock_goals", map[string]any{
		"category": w.CategoryA.Id, "location": rlf.Id, "variant": material.Variant5Point, "target": 4,
	})

	runner := core.NewMigrationsRunner(app, core.AppMigrations)
	check := func(stage string) {
		t.Helper()
		category, err := app.FindRecordById("categories", w.CategoryA.Id)
		if err != nil {
			t.Fatal(err)
		}
		if got := category.GetStringSlice("variants"); len(got) != 2 || got[0] != "5-Punkt" || got[1] != "2-Punkt" {
			t.Fatalf("%s: category variants = %q", stage, got)
		}
		item, err := app.FindRecordById("items", w.ItemA.Id)
		if err != nil {
			t.Fatal(err)
		}
		if got := item.GetString("variant"); got != "2-Punkt" {
			t.Fatalf("%s: item variant = %q", stage, got)
		}
		g, err := app.FindRecordById("stock_goals", goal.Id)
		if err != nil {
			t.Fatal(err)
		}
		if got := g.GetString("variant"); got != "5-Punkt" {
			t.Fatalf("%s: goal variant = %q", stage, got)
		}
	}
	for _, field := range []struct {
		collection, name string
		want             core.Field
	}{
		{"categories", "variants", &core.JSONField{}},
		{"items", "variant", &core.TextField{}},
		{"stock_goals", "variant", &core.TextField{}},
	} {
		col, err := app.FindCollectionByNameOrId(field.collection)
		if err != nil {
			t.Fatal(err)
		}
		if got := col.Fields.GetByName(field.name); got == nil || got.Type() != field.want.Type() {
			t.Fatalf("%s.%s is %v, want %s", field.collection, field.name, got, field.want.Type())
		}
	}

	if _, err := runner.Down(1); err != nil {
		t.Fatalf("down: %v", err)
	}
	check("after down")
	if _, err := runner.Up(); err != nil {
		t.Fatalf("up: %v", err)
	}
	check("after up")
}
