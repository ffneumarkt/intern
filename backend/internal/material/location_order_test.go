package material_test

import (
	"slices"
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tests"

	"github.com/ffneumarkt/intern/backend/internal/testenv"
)

// locationNames lists the locations by their position.
func locationNames(t *testing.T, app core.App) string {
	t.Helper()
	records, err := app.FindAllRecords("locations")
	if err != nil {
		t.Fatal(err)
	}
	slices.SortFunc(records, func(a, b *core.Record) int { return a.GetInt("position") - b.GetInt("position") })
	names := make([]string, 0, len(records))
	for _, r := range records {
		names = append(names, r.GetString("name"))
	}
	return strings.Join(names, ",")
}

func TestANewLocationGoesToTheEnd(t *testing.T) {
	app := testenv.New(t)
	newLocation(t, app, "RLF")
	testenv.Create(t, app, "locations", map[string]any{"name": "LAST", "position": -5})
	if got := locationNames(t, app); got != "AS-Werkstatt,RLF,LAST" {
		t.Errorf("order = %s", got)
	}
}

func TestPutLocationOrder(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	home := defaultLocation(t, app).Id
	rlf := newLocation(t, app, "RLF").Id
	last := newLocation(t, app, "LAST").Id

	body := func(ids ...string) string { return `{"ids":["` + strings.Join(ids, `","`) + `"]}` }
	put := func(name string, as *core.Record, body string, status int, want string) {
		t.Helper()
		headers := map[string]string{"Content-Type": "application/json"}
		if as != nil {
			headers["Authorization"] = testenv.Token(t, as)
		}
		s := tests.ApiScenario{
			Name: name, Method: "PUT", URL: "/api/material/locations/order", Body: strings.NewReader(body), Headers: headers,
			ExpectedStatus: status, ExpectedContent: []string{""}, DisableTestAppCleanup: true,
			TestAppFactory: func(testing.TB) *tests.TestApp { return app }, BeforeTestFunc: registerRoutes,
		}
		s.Test(t)
		if got := locationNames(t, app); got != want {
			t.Errorf("%s: order = %s, want %s", name, got, want)
		}
	}

	before := "AS-Werkstatt,RLF,LAST"
	put("anonymous rejected", nil, body(last, rlf, home), 401, before)
	put("use forbidden", w.Use, body(last, rlf, home), 403, before)
	put("check forbidden", w.Check, body(last, rlf, home), 403, before)
	put("missing list rejected", w.Manage, `{}`, 400, before)
	put("left out location rejected", w.Manage, body(last, rlf), 400, before)
	put("duplicate rejected", w.Manage, body(last, last, home), 400, before)
	put("unknown location rejected", w.Manage, body(last, rlf, "missing"), 400, before)
	put("manage in one category orders", w.Mixed, body(last, rlf, home), 204, "LAST,RLF,AS-Werkstatt")
}
