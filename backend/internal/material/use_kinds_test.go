package material_test

import (
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tests"

	"github.com/ffneumarkt/intern/backend/internal/testenv"
)

func TestPutUseKindOrder(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	put := func(as *core.Record, body string, status int) {
		t.Helper()
		s := tests.ApiScenario{
			Method: "PUT", URL: "/api/material/use-kinds/order", Body: strings.NewReader(body),
			Headers:        map[string]string{"Content-Type": "application/json", "Authorization": testenv.Token(t, as)},
			ExpectedStatus: status, ExpectedContent: []string{""}, DisableTestAppCleanup: true,
			TestAppFactory: func(testing.TB) *tests.TestApp { return app }, BeforeTestFunc: registerRoutes,
		}
		s.Test(t)
	}
	put(w.Check, `{"ids":["other","operation","exercise"]}`, 403)
	put(w.Manage, `{"ids":["other","operation"]}`, 400)
	put(w.Manage, `{"ids":["other","operation","exercise"]}`, 204)
	for i, id := range []string{"other", "operation", "exercise"} {
		r, err := app.FindRecordById("use_kinds", id)
		if err != nil || r.GetInt("position") != i+1 {
			t.Errorf("%s: %v %v", id, r, err)
		}
	}
}

func TestTheLastUseKindStays(t *testing.T) {
	app := testenv.New(t)
	for i, id := range []string{"other", "operation", "exercise"} {
		r, err := app.FindRecordById("use_kinds", id)
		if err != nil {
			t.Fatal(err)
		}
		if err := app.Delete(r); (err != nil) != (i == 2) {
			t.Errorf("delete %s: %v", id, err)
		}
	}
}
