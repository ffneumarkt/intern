package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(addRegulatorCheck, removeRegulatorCheck)
}

// The procedure "regulator" asks for the readings of the Lungenautomat test. They are stored by name in
// readings, so a further test needs no fields of its own; the mask test keeps its three number fields. The
// yearly check of an existing category "Lungenautomaten" gets the procedure.
func addRegulatorCheck(app core.App) error {
	if err := setProcedures(app, "mask", "regulator", "bulk"); err != nil {
		return err
	}
	checks, err := app.FindCollectionByNameOrId("checks")
	if err != nil {
		return err
	}
	checks.Fields.Add(&core.JSONField{Name: "readings", MaxSize: 2000})
	if err := app.Save(checks); err != nil {
		return err
	}
	_, err = app.DB().NewQuery(`UPDATE check_types SET procedure = 'regulator' WHERE name = 'Jahresprüfung' AND procedure = ''
		AND category IN (SELECT id FROM categories WHERE name = 'Lungenautomaten')`).Execute()
	return err
}

func removeRegulatorCheck(app core.App) error {
	if _, err := app.DB().NewQuery("UPDATE check_types SET procedure = '' WHERE procedure = 'regulator'").Execute(); err != nil {
		return err
	}
	checks, err := app.FindCollectionByNameOrId("checks")
	if err != nil {
		return err
	}
	checks.Fields.RemoveByName("readings")
	if err := app.Save(checks); err != nil {
		return err
	}
	return setProcedures(app, "mask", "bulk")
}

func setProcedures(app core.App, values ...string) error {
	checkTypes, err := app.FindCollectionByNameOrId("check_types")
	if err != nil {
		return err
	}
	checkTypes.Fields.GetByName("procedure").(*core.SelectField).Values = values
	return app.Save(checkTypes)
}
