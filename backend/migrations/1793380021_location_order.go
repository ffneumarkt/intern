package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

func init() {
	m.Register(addLocationOrder, removeLocationOrder)
}

// addLocationOrder gives the locations the order they are shown in. The existing ones keep theirs: by
// name, with the default (the workshop) last. The server sets the position, see material.Register.
func addLocationOrder(app core.App) error {
	locations, err := app.FindCollectionByNameOrId("locations")
	if err != nil {
		return err
	}
	locations.Fields.Add(&core.NumberField{Name: "position", OnlyInt: true})
	locations.UpdateRule = types.Pointer(manageAnywhere + ` && @request.body.is_default:changed = false && @request.body.position:changed = false`)
	if err := app.Save(locations); err != nil {
		return err
	}
	_, err = app.DB().NewQuery(`UPDATE locations SET position = (
		SELECT ordered.n FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY is_default, name COLLATE NOCASE) AS n FROM locations) ordered
		WHERE ordered.id = locations.id)`).Execute()
	return err
}

func removeLocationOrder(app core.App) error {
	locations, err := app.FindCollectionByNameOrId("locations")
	if err != nil {
		return err
	}
	locations.UpdateRule = types.Pointer(manageAnywhere + ` && @request.body.is_default:changed = false`)
	locations.Fields.RemoveByName("position")
	return app.Save(locations)
}
