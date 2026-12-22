package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(retireKeepsLocation, retireMayMove)
}

// retireKeepsLocation stops the check level from changing an item's location along with retiring it:
// since moves are history, an item changes place only through a move, a use or a check.
func retireKeepsLocation(app core.App) error {
	return setItemUpdateRule(app, "name", "serial", "barcode", "manufactured_on", "note", "variant", "location")
}

func retireMayMove(app core.App) error {
	return setItemUpdateRule(app, "name", "serial", "barcode", "manufactured_on", "note", "variant")
}

// setItemUpdateRule lets manage change everything but the category and lets check only retire, keeping kept.
func setItemUpdateRule(app core.App, kept ...string) error {
	items, err := app.FindCollectionByNameOrId("items")
	if err != nil {
		return err
	}
	retiring := `@request.body.status = "retired"`
	items.UpdateRule = rule(
		unchanged("category"),
		either(unchanged("status"), retiring),
		either(perm("category", "manage"), "("+perm("category", "check")+" && "+retiring+" && "+unchanged(kept...)+")"),
	)
	return app.Save(items)
}
