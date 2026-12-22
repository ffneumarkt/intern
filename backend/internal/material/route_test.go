package material_test

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tests"

	"github.com/ffneumarkt/intern/backend/internal/material"
	"github.com/ffneumarkt/intern/backend/internal/testenv"
)

func registerRoutes(t testing.TB, app *tests.TestApp, e *core.ServeEvent) {
	material.RegisterRoutes(e, func() time.Time { return time.Date(2026, 10, 30, 0, 0, 0, 0, time.UTC) })
}

type dueCase struct {
	name     string
	query    string
	as       *core.Record
	status   int
	contains []string
	lacks    []string
	after    func(t testing.TB, app *tests.TestApp, res *http.Response)
}

func runDue(t *testing.T, app *tests.TestApp, c dueCase) {
	t.Helper()
	headers := map[string]string{}
	if c.as != nil {
		headers["Authorization"] = testenv.Token(t, c.as)
	}
	s := tests.ApiScenario{
		Name: c.name, Method: "GET", URL: "/api/material/due" + c.query, Headers: headers,
		ExpectedStatus: c.status, ExpectedContent: c.contains, NotExpectedContent: c.lacks,
		DisableTestAppCleanup: true,
		TestAppFactory:        func(testing.TB) *tests.TestApp { return app },
		BeforeTestFunc:        registerRoutes,
		AfterTestFunc:         c.after,
	}
	if len(s.ExpectedContent) == 0 {
		s.ExpectedContent = []string{""}
	}
	s.Test(t)
}

func setCreated(t *testing.T, app core.App, id, instant string) {
	t.Helper()
	_, err := app.DB().Update("items", dbx.Params{"created": instant}, dbx.HashExp{"id": id}).Execute()
	if err != nil {
		t.Fatal(err)
	}
}

func TestDueRouteAccess(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)

	runDue(t, app, dueCase{name: "anonymous", status: 401})
	runDue(t, app, dueCase{name: "use sees own category", as: w.Use, status: 200,
		contains: []string{`"name":"Item A"`, `"categoryId":"` + w.CategoryA.Id + `"`}, lacks: []string{"Item B"}})
	runDue(t, app, dueCase{name: "category filter", as: w.Mixed, query: "?category=" + w.CategoryA.Id, status: 200,
		contains: []string{"Item A"}, lacks: []string{"Item B"}})
	runDue(t, app, dueCase{name: "forbidden category", as: w.Use, query: "?category=" + w.CategoryB.Id, status: 403})
	runDue(t, app, dueCase{name: "unknown category", as: w.Use, query: "?category=nope", status: 403})
	runDue(t, app, dueCase{name: "mixed sees both", as: w.Mixed, status: 200, contains: []string{"Item A", "Item B"}})
	runDue(t, app, dueCase{name: "no permission is an empty list", as: w.None, status: 200, contains: []string{`{"items":[]}`}})
}

func TestDueRouteComputesDues(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	testenv.Create(t, app, "checks", map[string]any{"item": w.ItemA.Id, "check_type": w.CheckTypeA.Id,
		"date": "2025-10-21", "result": "passed", "performed_by": w.Check.Id})

	runDue(t, app, dueCase{name: "check due", as: w.Use, status: 200, contains: []string{
		`"state":"overdue"`,
		`"dues":[{"kind":"check","checkTypeId":"` + w.CheckTypeA.Id + `","date":"2026-10-21","state":"overdue"}]`,
	}})
}

func TestDueRouteUsesCreationDayInVienna(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	setCreated(t, app, w.ItemA.Id, "2026-10-29 23:30:00.000Z")

	runDue(t, app, dueCase{name: "next day in Vienna", as: w.Use, status: 200, contains: []string{
		`"date":"2026-10-30","state":"dueToday"`,
	}})
}

func TestDueRouteCountsUses(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	w.CheckTypeA.Set("after_use", true)
	if err := app.Save(w.CheckTypeA); err != nil {
		t.Fatal(err)
	}
	testenv.Create(t, app, "checks", map[string]any{"item": w.ItemA.Id, "check_type": w.CheckTypeA.Id,
		"date": "2026-10-01", "result": "passed", "performed_by": w.Check.Id})
	testenv.Create(t, app, "uses", map[string]any{"item": w.ItemA.Id, "date": "2026-10-20", "kind": "other", "created_by": w.Use.Id})

	runDue(t, app, dueCase{name: "after use", as: w.Use, status: 200, contains: []string{`"date":"2026-10-20"`}})
}

func TestDueRoutePassesCategoryAndAlsoSatisfies(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	w.CategoryA.Set("max_service_life_years", 10)
	if err := app.Save(w.CategoryA); err != nil {
		t.Fatal(err)
	}
	w.ItemA.Set("manufactured_on", "2016-03-01")
	if err := app.Save(w.ItemA); err != nil {
		t.Fatal(err)
	}
	major := testenv.Create(t, app, "check_types", map[string]any{"category": w.CategoryA.Id, "name": "Major",
		"interval_months": 60, "also_satisfies": []string{w.CheckTypeA.Id}})
	testenv.Create(t, app, "checks", map[string]any{"item": w.ItemA.Id, "check_type": major.Id,
		"date": "2026-06-01", "result": "passed", "performed_by": w.Check.Id})

	runDue(t, app, dueCase{name: "both reach the calculation", as: w.Use, status: 200, contains: []string{
		`"manufacturedOn":"2016-03-01"`,
		`"kind":"endOfLife","date":"2026-03-01","state":"overdue"`,
		`"checkTypeId":"` + w.CheckTypeA.Id + `","date":"2027-06-01"`,
	}})
}

func TestDueRouteKeepsRetiredItems(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	w.ItemA.Set("status", "retired")
	if err := app.Save(w.ItemA); err != nil {
		t.Fatal(err)
	}
	runDue(t, app, dueCase{name: "retired", as: w.Use, status: 200, contains: []string{
		`"status":"retired","state":"ok","dues":[]`,
	}})
}

func TestDueRouteSortsItemsByName(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	testenv.Create(t, app, "items", map[string]any{"category": w.CategoryA.Id, "name": "Aaa", "status": "active"})
	runDue(t, app, dueCase{name: "sorted", as: w.Use, status: 200, after: func(t testing.TB, _ *tests.TestApp, res *http.Response) {
		var body struct {
			Items []struct{ Name string }
		}
		if err := json.NewDecoder(res.Body).Decode(&body); err != nil {
			t.Fatal(err)
		}
		if len(body.Items) != 2 || body.Items[0].Name != "Aaa" || body.Items[1].Name != "Item A" {
			t.Errorf("items = %+v", body.Items)
		}
	}})
}

func TestDueRouteCarriesTheLocationOfAnItem(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	rlf := newLocation(t, app, "RLF")
	w.ItemA.Set("location", rlf.Id)
	if err := app.Save(w.ItemA); err != nil {
		t.Fatal(err)
	}

	runDue(t, app, dueCase{name: "location of the item", as: w.Use, status: 200,
		contains: []string{`"locationId":"` + rlf.Id + `"`}})
}

func TestDueRouteCarriesTheVariantOfAnItem(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	w.CategoryA.Set("variants", material.MaskVariants())
	if err := app.Save(w.CategoryA); err != nil {
		t.Fatal(err)
	}
	w.ItemA.Set("variant", material.Variant5Point)
	if err := app.Save(w.ItemA); err != nil {
		t.Fatal(err)
	}

	runDue(t, app, dueCase{name: "variant of the item", as: w.Use, status: 200,
		contains: []string{`"variant":"5-Punkt"`}})
}

func TestPutCategoryGoalsReplacesAtomically(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	w.CategoryA.Set("variants", material.MaskVariants())
	if err := app.Save(w.CategoryA); err != nil {
		t.Fatal(err)
	}
	rlf := newLocation(t, app, "RLF")
	last := newLocation(t, app, "LAST")

	put := func(name string, as *core.Record, categoryID, body string, status int) {
		t.Helper()
		headers := map[string]string{"Content-Type": "application/json"}
		if as != nil {
			headers["Authorization"] = testenv.Token(t, as)
		}
		s := tests.ApiScenario{
			Name:                  name,
			Method:                "PUT",
			URL:                   "/api/material/categories/" + categoryID + "/goals",
			Body:                  strings.NewReader(body),
			Headers:               headers,
			ExpectedStatus:        status,
			ExpectedContent:       []string{""},
			DisableTestAppCleanup: true,
			TestAppFactory:        func(testing.TB) *tests.TestApp { return app },
			BeforeTestFunc:        registerRoutes,
		}
		s.Test(t)
	}

	validBody := `{"goals":[{"locationId":"` + rlf.Id + `","variant":"5-Punkt","target":7},{"locationId":"` + rlf.Id + `","variant":"2-Punkt","target":7},{"locationId":"` + last.Id + `","variant":"5-Punkt","target":3}]}`

	put("anonymous rejected", nil, w.CategoryA.Id, validBody, 401)
	put("use forbidden", w.Use, w.CategoryA.Id, validBody, 403)
	put("check forbidden", w.Check, w.CategoryA.Id, validBody, 403)
	put("manage of other category forbidden", w.Mixed, w.CategoryA.Id, validBody, 403)
	put("missing goals rejected", w.Manage, w.CategoryA.Id, `{}`, 400)
	put("negative target rejected", w.Manage, w.CategoryA.Id, `{"goals":[{"locationId":"`+rlf.Id+`","variant":"5-Punkt","target":-1}]}`, 400)
	put("duplicate entry rejected", w.Manage, w.CategoryA.Id,
		`{"goals":[{"locationId":"`+rlf.Id+`","variant":"5-Punkt","target":5},{"locationId":"`+rlf.Id+`","variant":"5-Punkt","target":7}]}`, 400)

	// Manage creates three goals in one request.
	put("manage saves goals", w.Manage, w.CategoryA.Id, validBody, 204)
	if n, err := app.CountRecords("stock_goals", dbx.HashExp{"category": w.CategoryA.Id}); err != nil || n != 3 {
		t.Fatalf("saved goals = %d (err %v), want 3", n, err)
	}

	// A request with one valid change and one invalid goal rolls back completely.
	badMixed := `{"goals":[{"locationId":"` + rlf.Id + `","variant":"5-Punkt","target":9},{"locationId":"missing-loc","variant":"2-Punkt","target":4}]}`
	put("invalid goal rolls back transaction", w.Manage, w.CategoryA.Id, badMixed, 400)
	rlf5, err := app.FindFirstRecordByFilter("stock_goals", "category = {:c} && location = {:l} && variant = {:v}",
		dbx.Params{"c": w.CategoryA.Id, "l": rlf.Id, "v": "5-Punkt"})
	if err != nil || rlf5.GetInt("target") != 7 {
		t.Fatalf("rlf 5-Punkt after rollback = %v (err %v), want 7", rlf5, err)
	}
	if n, err := app.CountRecords("stock_goals", dbx.HashExp{"category": w.CategoryA.Id}); err != nil || n != 3 {
		t.Fatalf("goals count after rollback = %d (err %v), want 3", n, err)
	}

	// Updating one goal and omitting/zeroing others updates and deletes atomically.
	updateBody := `{"goals":[{"locationId":"` + rlf.Id + `","variant":"5-Punkt","target":8},{"locationId":"` + last.Id + `","variant":"5-Punkt","target":0}]}`
	put("manage updates and removes goals", w.Manage, w.CategoryA.Id, updateBody, 204)
	remaining, err := app.FindAllRecords("stock_goals", dbx.HashExp{"category": w.CategoryA.Id})
	if err != nil {
		t.Fatal(err)
	}
	if len(remaining) != 1 || remaining[0].GetString("location") != rlf.Id || remaining[0].GetString("variant") != "5-Punkt" || remaining[0].GetInt("target") != 8 {
		t.Fatalf("remaining goals = %+v, want single RLF 5-Punkt=8", remaining)
	}
}

func TestDueRouteCarriesTheOpenCareStep(t *testing.T) {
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
	runDue(t, app, dueCase{name: "open action", as: w.Use, status: 200,
		contains: []string{`"state":"care"`, `"care":{"id":"waschen","label":"Zu waschen","done":"Gewaschen"}`}})

	testenv.Create(t, app, "care", map[string]any{"item": w.ItemA.Id, "step": "waschen", "date": "2026-10-30", "done_by": w.Use.Id})
	runDue(t, app, dueCase{name: "wait", as: w.Use, status: 200,
		contains: []string{`"state":"waiting"`, `"care":{"id":"trocknen","label":"Trocknet","until":"2026-10-31"}`}})
}

func TestDueRouteUsesTheDaysOfTheCategory(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	w.CheckTypeA.Set("interval_months", 12)
	w.CheckTypeA.Set("after_use", false)
	if err := app.Save(w.CheckTypeA); err != nil {
		t.Fatal(err)
	}
	// Due on 2026-11-29, 30 days after the test's today.
	testenv.Create(t, app, "checks", map[string]any{"item": w.ItemA.Id, "check_type": w.CheckTypeA.Id, "date": "2025-11-29", "result": "passed", "performed_by": w.Check.Id})
	runDue(t, app, dueCase{name: "14 days unless set", as: w.Use, status: 200, contains: []string{`"state":"ok"`}})
	w.CategoryA.Set("due_soon_days", 30)
	if err := app.Save(w.CategoryA); err != nil {
		t.Fatal(err)
	}
	runDue(t, app, dueCase{name: "30 days", as: w.Use, status: 200, contains: []string{`"state":"dueSoon"`}})
}
