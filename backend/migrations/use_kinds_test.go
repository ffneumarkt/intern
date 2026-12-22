package migrations_test

import (
	"testing"

	"github.com/ffneumarkt/intern/backend/internal/testenv"
)

func TestUseKindRules(t *testing.T) {
	e := newRulesEnv(t)
	w := e.w
	list := records("use_kinds")
	e.run(t, "anyone logged in reads", request{as: w.None, method: "GET", url: list, status: 200, contains: []string{`"id":"operation"`, `"name":"Einsatz"`, "Übung", "Sonstiges"}})
	e.run(t, "anonymous sees none", request{method: "GET", url: list, status: 200, lacks: []string{"Einsatz"}})
	e.run(t, "check level cannot add", request{as: w.Check, method: "POST", url: list, body: `{"name":"Schulung"}`, status: 400})
	e.run(t, "manage in one category may add", request{as: w.Mixed, method: "POST", url: list, body: `{"name":"Schulung"}`, status: 200, contains: []string{`"position":4`}})
	e.run(t, "names are unique", request{as: w.Manage, method: "POST", url: list, body: `{"name":"Schulung"}`, status: 400})
	e.run(t, "manage renames", request{as: w.Manage, method: "PATCH", url: record("use_kinds", "exercise"), body: `{"name":"Probe"}`, status: 200})
	e.run(t, "check level cannot rename", request{as: w.Check, method: "PATCH", url: record("use_kinds", "exercise"), body: `{"name":"x"}`, status: 404})
	e.run(t, "the position changes only through the order route", request{as: w.Manage, method: "PATCH", url: record("use_kinds", "exercise"), body: `{"position":9}`, status: 404})

	testenv.Create(t, e.app, "uses", map[string]any{"item": w.ItemA.Id, "date": "2026-10-01", "kind": "operation", "created_by": w.Use.Id})
	e.run(t, "one in use stays", request{as: w.Manage, method: "DELETE", url: record("use_kinds", "operation"), status: 400})
	e.run(t, "an unused one goes", request{as: w.Manage, method: "DELETE", url: record("use_kinds", "other"), status: 204})
	e.run(t, "a use needs a known kind", request{as: w.Use, method: "POST", url: records("uses"), status: 400,
		body: `{"item":"` + w.ItemA.Id + `","date":"2026-10-01","kind":"other","created_by":"` + w.Use.Id + `"}`})
}
