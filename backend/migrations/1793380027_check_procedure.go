package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(addCheckProcedure, removeCheckProcedure)
}

// A check type names how its check is done: "mask" asks for the readings of the mask test, "bulk" is done by
// an outside company for many items at once and can be recorded together. Empty is a plain check. It replaces
// the switch "measurements", which could only mean the mask test.
func addCheckProcedure(app core.App) error {
	checkTypes, err := app.FindCollectionByNameOrId("check_types")
	if err != nil {
		return err
	}
	checkTypes.Fields.Add(&core.SelectField{Name: "procedure", MaxSelect: 1, Values: []string{"mask", "bulk"}})
	if err := app.Save(checkTypes); err != nil {
		return err
	}
	if _, err := app.DB().NewQuery("UPDATE check_types SET procedure = 'mask' WHERE measurements = TRUE").Execute(); err != nil {
		return err
	}
	checkTypes.Fields.RemoveByName("measurements")
	return app.Save(checkTypes)
}

func removeCheckProcedure(app core.App) error {
	checkTypes, err := app.FindCollectionByNameOrId("check_types")
	if err != nil {
		return err
	}
	checkTypes.Fields.Add(&core.BoolField{Name: "measurements"})
	if err := app.Save(checkTypes); err != nil {
		return err
	}
	if _, err := app.DB().NewQuery("UPDATE check_types SET measurements = TRUE WHERE procedure = 'mask'").Execute(); err != nil {
		return err
	}
	checkTypes.Fields.RemoveByName("procedure")
	return app.Save(checkTypes)
}
