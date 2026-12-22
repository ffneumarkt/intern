package migrations_test

import (
	"fmt"
	"testing"

	"github.com/pocketbase/pocketbase/core"

	"github.com/ffneumarkt/intern/backend/internal/testenv"
)

func moveBody(item, to, user *core.Record) string {
	return fmt.Sprintf(`{"item":%q,"to_location":%q,"moved_by":%q}`, item.Id, to.Id, user.Id)
}

func TestMoveRules(t *testing.T) {
	e := newRulesEnv(t)
	w := e.w
	rlf := testenv.Create(t, e.app, "locations", map[string]any{"name": "RLF"})
	list := records("moves")

	e.run(t, "use level moves an item of its category", request{as: w.Use, method: "POST", url: list, body: moveBody(w.ItemA, rlf, w.Use), status: 200})
	e.run(t, "no move in another category", request{as: w.Use, method: "POST", url: list, body: moveBody(w.ItemB, rlf, w.Use), status: 400})
	e.run(t, "no move in another name", request{as: w.Use, method: "POST", url: list, body: moveBody(w.ItemA, rlf, w.Check), status: 400})
	e.run(t, "no permission cannot move", request{as: w.None, method: "POST", url: list, body: moveBody(w.ItemA, rlf, w.None), status: 400})
	e.run(t, "anonymous cannot move", request{method: "POST", url: list, body: moveBody(w.ItemA, rlf, w.Use), status: 400})

	e.run(t, "use level reads moves of its category", request{as: w.Use, method: "GET", url: list, status: 200, contains: []string{w.ItemA.Id}})
	e.run(t, "no permission reads none", request{as: w.None, method: "GET", url: list, status: 200, lacks: []string{w.ItemA.Id}})

	moves, err := e.app.FindAllRecords("moves")
	if err != nil || len(moves) != 1 {
		t.Fatalf("moves = %v, %v; want one", moves, err)
	}
	e.run(t, "no update", request{as: w.Manage, method: "PATCH", url: record("moves", moves[0].Id), body: `{"to_location":""}`, status: 403})
	e.run(t, "no delete", request{as: w.Manage, method: "DELETE", url: record("moves", moves[0].Id), status: 403})

	w.ItemA.Set("status", "retired")
	if err := e.app.Save(w.ItemA); err != nil {
		t.Fatal(err)
	}
	def, err := e.app.FindFirstRecordByData("locations", "is_default", true)
	if err != nil {
		t.Fatal(err)
	}
	e.run(t, "no move of a retired item", request{as: w.Use, method: "POST", url: list, body: moveBody(w.ItemA, def, w.Use), status: 400})
}

// Only a move or a use and check change where an item is for the check level: retiring keeps the location.
func TestCheckLevelCannotMoveWhileRetiring(t *testing.T) {
	e := newRulesEnv(t)
	w := e.w
	rlf := testenv.Create(t, e.app, "locations", map[string]any{"name": "RLF"})
	moved := fmt.Sprintf(`{"status":"retired","location":%q}`, rlf.Id)

	e.run(t, "no move while retiring", request{as: w.Check, method: "PATCH", url: record("items", w.ItemA.Id), body: moved, status: 404})
	e.run(t, "retires", request{as: w.Check, method: "PATCH", url: record("items", w.ItemA.Id), body: `{"status":"retired"}`, status: 200})
	e.run(t, "no move of a retired item", request{as: w.Check, method: "PATCH", url: record("items", w.ItemA.Id), body: moved, status: 404})
}

// A location change is history: it goes through a move (or a use or check), never a plain edit.
func TestManageLevelMovesOnlyThroughAMove(t *testing.T) {
	e := newRulesEnv(t)
	w := e.w
	rlf := testenv.Create(t, e.app, "locations", map[string]any{"name": "RLF"})
	item := record("items", w.ItemA.Id)

	e.run(t, "no location change in an edit", request{as: w.Manage, method: "PATCH", url: item, body: fmt.Sprintf(`{"location":%q}`, rlf.Id), status: 404})
	e.run(t, "an edit that keeps the location", request{as: w.Manage, method: "PATCH", url: item, body: fmt.Sprintf(`{"name":"Umbenannt","location":%q}`, w.ItemA.GetString("location")), status: 200})
	e.run(t, "moves instead", request{as: w.Manage, method: "POST", url: records("moves"), body: moveBody(w.ItemA, rlf, w.Manage), status: 200})
	e.run(t, "no clearing the location", request{as: w.Manage, method: "PATCH", url: item, body: `{"location":""}`, status: 404})
}
