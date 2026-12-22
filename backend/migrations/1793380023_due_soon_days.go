package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

func init() {
	m.Register(addDueSoonDays, removeDueSoonDays)
}

// addDueSoonDays lets a category say how many days ahead its items are due soon; empty keeps the 14 days
// of internal/due.
func addDueSoonDays(app core.App) error {
	categories, err := app.FindCollectionByNameOrId("categories")
	if err != nil {
		return err
	}
	categories.Fields.Add(&core.NumberField{Name: "due_soon_days", OnlyInt: true, Min: types.Pointer(0.0), Max: types.Pointer(365.0)})
	return app.Save(categories)
}

func removeDueSoonDays(app core.App) error {
	categories, err := app.FindCollectionByNameOrId("categories")
	if err != nil {
		return err
	}
	categories.Fields.RemoveByName("due_soon_days")
	return app.Save(categories)
}
