package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(addMoves, removeMoves)
}

// addMoves records moving an item from one location to another outside a use or a check (a mask taken
// off a truck, a valid one loaded onto it). The material hook sets the item's location and where it came
// from. Every member with a level in the category may move; moves are history and never change.
func addMoves(app core.App) error {
	items, err := app.FindCollectionByNameOrId("items")
	if err != nil {
		return err
	}
	locations, err := app.FindCollectionByNameOrId("locations")
	if err != nil {
		return err
	}
	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		return err
	}
	moves := core.NewBaseCollection("moves")
	moves.Fields.Add(
		// Like uses and checks, a move is history: it keeps its item from being deleted.
		reference("item", items),
		&core.RelationField{Name: "from_location", CollectionId: locations.Id, MaxSelect: 1},
		reference("to_location", locations),
		reference("moved_by", users),
		created(),
	)
	moves.ListRule = rule(anyLevel("item.category"))
	moves.ViewRule = rule(anyLevel("item.category"))
	moves.CreateRule = rule(anyLevel("item.category"), `@request.body.moved_by = @request.auth.id`, `item.status != "retired"`)
	return app.Save(moves)
}

func removeMoves(app core.App) error {
	moves, err := app.FindCollectionByNameOrId("moves")
	if err != nil {
		return err
	}
	return app.Delete(moves)
}
