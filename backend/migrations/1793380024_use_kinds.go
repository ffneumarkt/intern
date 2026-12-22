package migrations

import (
	"fmt"

	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

func init() {
	m.Register(addUseKinds, removeUseKinds)
}

// fixedUseKinds are the kinds a use could have before they became a list; their old values are their ids,
// so recorded uses and corrections keep their meaning.
var fixedUseKinds = []struct{ id, name string }{{"operation", "Einsatz"}, {"exercise", "Übung"}, {"other", "Sonstiges"}}

// addUseKinds turns the kinds of a use into a managed list, for whoever manages a category, like the
// locations. A kind in use cannot be deleted.
func addUseKinds(app core.App) error {
	kinds := core.NewBaseCollection("use_kinds")
	kinds.Fields.GetByName("id").(*core.TextField).Min = 1
	kinds.Fields.Add(
		&core.TextField{Name: "name", Required: true},
		&core.NumberField{Name: "position", OnlyInt: true},
		created(),
	)
	kinds.AddIndex("idx_use_kinds_name", true, "name", "")
	kinds.ListRule, kinds.ViewRule = types.Pointer(loggedIn), types.Pointer(loggedIn)
	kinds.CreateRule = types.Pointer(manageAnywhere)
	kinds.UpdateRule = types.Pointer(manageAnywhere + ` && @request.body.position:changed = false`)
	kinds.DeleteRule = types.Pointer(manageAnywhere)
	if err := app.Save(kinds); err != nil {
		return err
	}
	for i, kind := range fixedUseKinds {
		r := core.NewRecord(kinds)
		r.Set("id", kind.id)
		r.Set("name", kind.name)
		r.Set("position", i+1)
		if err := app.Save(r); err != nil {
			return err
		}
	}
	return replaceUseKind(app, reference("next_kind", kinds), "")
}

func removeUseKinds(app core.App) error {
	values := make([]string, 0, len(fixedUseKinds))
	for _, kind := range fixedUseKinds {
		values = append(values, kind.id)
	}
	// A kind added since then has no fixed value; its uses become "other".
	where := `CASE WHEN kind IN ('operation', 'exercise', 'other') THEN kind ELSE 'other' END`
	if err := replaceUseKind(app, &core.SelectField{Name: "next_kind", Required: true, MaxSelect: 1, Values: values}, where); err != nil {
		return err
	}
	kinds, err := app.FindCollectionByNameOrId("use_kinds")
	if err != nil {
		return err
	}
	return app.Delete(kinds)
}

// replaceUseKind puts field in the place of uses.kind, since a field cannot change its type. value is the SQL
// for the new value; empty keeps the old one.
func replaceUseKind(app core.App, field core.Field, value string) error {
	uses, err := app.FindCollectionByNameOrId("uses")
	if err != nil {
		return err
	}
	uses.Fields.Add(field)
	if err := app.Save(uses); err != nil {
		return err
	}
	if value == "" {
		value = "kind"
	}
	if _, err := app.DB().NewQuery(fmt.Sprintf("UPDATE uses SET next_kind = %s", value)).Execute(); err != nil {
		return err
	}
	uses.Fields.RemoveByName("kind")
	if err := app.Save(uses); err != nil {
		return err
	}
	uses.Fields.GetByName("next_kind").SetName("kind")
	return app.Save(uses)
}
