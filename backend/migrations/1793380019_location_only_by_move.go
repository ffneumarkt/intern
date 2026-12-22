package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(locationOnlyByMove, retireKeepsLocation)
}

// locationOnlyByMove keeps every level, manage included, from changing an item's location in an edit:
// the item form moves it through a move, so the change shows in the item's history.
func locationOnlyByMove(app core.App) error {
	items, err := app.FindCollectionByNameOrId("items")
	if err != nil {
		return err
	}
	retiring := `@request.body.status = "retired"`
	items.UpdateRule = rule(
		unchanged("category", "location"),
		either(unchanged("status"), retiring),
		either(perm("category", "manage"), "("+perm("category", "check")+" && "+retiring+" && "+unchanged("name", "serial", "barcode", "manufactured_on", "note", "variant")+")"),
	)
	return app.Save(items)
}
