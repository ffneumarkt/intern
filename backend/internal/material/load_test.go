package material_test

import (
	"testing"
	"time"

	"github.com/ffneumarkt/intern/backend/internal/due"
	"github.com/ffneumarkt/intern/backend/internal/material"
	"github.com/ffneumarkt/intern/backend/internal/testenv"
)

var today = time.Date(2026, 10, 30, 0, 0, 0, 0, time.UTC)

func TestLoadDues(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	testenv.Create(t, app, "checks", map[string]any{"item": w.ItemA.Id, "check_type": w.CheckTypeA.Id,
		"date": "2025-10-21", "result": "passed", "performed_by": w.Check.Id})

	got, err := material.LoadDues(app, []string{w.CategoryA.Id}, today)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0].Record.Id != w.ItemA.Id {
		t.Fatalf("got %d entries, want only item A", len(got))
	}
	found := false
	for _, d := range got[0].Result.Dues {
		if d.Kind == due.KindCheck && d.CheckTypeID == w.CheckTypeA.Id {
			found = true
		}
	}
	if !found {
		t.Errorf("dues %+v lack the check due of %s", got[0].Result.Dues, w.CheckTypeA.Id)
	}
}

func TestLoadDuesWithoutCategories(t *testing.T) {
	app := testenv.New(t)
	testenv.Seed(t, app)

	got, err := material.LoadDues(app, nil, today)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 0 {
		t.Errorf("got %d entries, want none", len(got))
	}
}

func TestLoadDuesFollowsCareSteps(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	w.CategoryA.Set("care_steps", material.MaskCareSteps())
	if err := app.Save(w.CategoryA); err != nil {
		t.Fatal(err)
	}
	w.CheckTypeA.Set("after_use", true)
	if err := app.Save(w.CheckTypeA); err != nil {
		t.Fatal(err)
	}
	testenv.Create(t, app, "uses", map[string]any{"item": w.ItemA.Id, "date": "2026-10-30", "kind": "other", "created_by": w.Use.Id})

	state := func() due.Result {
		t.Helper()
		got, err := material.LoadDues(app, []string{w.CategoryA.Id}, today)
		if err != nil || len(got) != 1 {
			t.Fatalf("got %v, %v", got, err)
		}
		return got[0].Result
	}
	if r := state(); r.State != due.StateCare || r.Care.Step.ID != "waschen" {
		t.Fatalf("after the use: %s %+v", r.State, r.Care)
	}
	testenv.Create(t, app, "care", map[string]any{"item": w.ItemA.Id, "step": "waschen", "date": "2026-10-30", "done_by": w.Use.Id})
	if r := state(); r.State != due.StateWaiting || r.Care.Step.ID != "trocknen" {
		t.Fatalf("after washing: %s %+v", r.State, r.Care)
	}
	// On one day the order of recording decides: a check closes the cycle, a use after it opens it again.
	time.Sleep(2 * time.Millisecond) // created has millisecond precision
	testenv.Create(t, app, "checks", map[string]any{"item": w.ItemA.Id, "check_type": w.CheckTypeA.Id, "date": "2026-10-30", "result": "passed", "performed_by": w.Check.Id})
	if r := state(); r.Care != nil {
		t.Fatalf("after the check: %s %+v", r.State, r.Care)
	}
	time.Sleep(2 * time.Millisecond)
	testenv.Create(t, app, "uses", map[string]any{"item": w.ItemA.Id, "date": "2026-10-30", "kind": "other", "created_by": w.Use.Id})
	if r := state(); r.State != due.StateCare || r.Care.Step.ID != "waschen" {
		t.Fatalf("after another use: %s %+v", r.State, r.Care)
	}
}
