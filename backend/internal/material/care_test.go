package material_test

import (
	"slices"
	"testing"

	"github.com/pocketbase/pocketbase/core"

	"github.com/ffneumarkt/intern/backend/internal/due"
	"github.com/ffneumarkt/intern/backend/internal/material"
	"github.com/ffneumarkt/intern/backend/internal/testenv"
)

func TestCareStepsValidation(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	refused := map[string]any{
		"unknown kind":        []map[string]any{{"id": "a", "kind": "branch", "label": "X"}},
		"empty label":         []map[string]any{{"id": "a", "kind": "action", "label": " ", "done": "Erledigt"}},
		"action without done": []map[string]any{{"id": "a", "kind": "action", "label": "Zu waschen"}},
		"wait under a day":    []map[string]any{{"id": "a", "kind": "wait", "label": "Trocknet", "days": 0}},
		"missing id":          []map[string]any{{"kind": "wait", "label": "Trocknet", "days": 1}},
		"duplicate ids": []map[string]any{
			{"id": "a", "kind": "wait", "label": "Trocknet", "days": 1},
			{"id": "a", "kind": "wait", "label": "Ruht", "days": 1},
		},
		"not a list": "Zu waschen",
	}
	for name, steps := range refused {
		w.CategoryA.Set("care_steps", steps)
		if err := app.Save(w.CategoryA); err == nil {
			t.Errorf("%s: saved", name)
		}
	}

	w.CategoryA.Set("care_steps", []map[string]any{
		{"id": "w", "kind": "action", "label": " Zu waschen ", "done": " Gewaschen "},
		{"id": "t", "kind": "wait", "label": "Trocknet", "days": 2},
	})
	if err := app.Save(w.CategoryA); err != nil {
		t.Fatal(err)
	}
	reloaded, err := app.FindRecordById("categories", w.CategoryA.Id)
	if err != nil {
		t.Fatal(err)
	}
	want := []due.CareStep{
		{ID: "w", Kind: "action", Label: "Zu waschen", Done: "Gewaschen"},
		{ID: "t", Kind: "wait", Label: "Trocknet", Days: 2},
	}
	if got := material.CareSteps(reloaded); !slices.Equal(got, want) {
		t.Fatalf("steps = %+v", got)
	}

	w.CategoryA.Set("care_steps", nil)
	if err := app.Save(w.CategoryA); err != nil {
		t.Fatalf("clearing the steps: %v", err)
	}
}

func TestCareEntryNeedsAnActionStepOfTheCategory(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	w.CategoryA.Set("care_steps", material.MaskCareSteps())
	if err := app.Save(w.CategoryA); err != nil {
		t.Fatal(err)
	}
	entry := func(step string) map[string]any {
		return map[string]any{"item": w.ItemA.Id, "step": step, "date": "2026-10-01", "done_by": w.Use.Id}
	}
	for _, step := range []string{"gone", "trocknen"} {
		r, err := saveNew(app, "care", entry(step))
		if err == nil {
			t.Errorf("step %q saved as %v", step, r)
		}
	}
	r := testenv.Create(t, app, "care", entry("waschen"))
	if got := r.GetString("step_done"); got != "Gewaschen" {
		t.Fatalf("step_done = %q", got)
	}
}

func saveNew(app core.App, collection string, data map[string]any) (*core.Record, error) {
	c, err := app.FindCollectionByNameOrId(collection)
	if err != nil {
		return nil, err
	}
	r := core.NewRecord(c)
	r.Load(data)
	return r, app.Save(r)
}
