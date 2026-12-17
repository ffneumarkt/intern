package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"

	"github.com/ffneumarkt/intern/backend/internal/material"
)

func init() {
	m.Register(freeVariants, fixedVariants)
}

// freeVariants lets admins name a category's variants themselves: the category keeps a JSON list of
// names, and items and stock goals store one of them as text. Which names are allowed is checked by
// the material hooks against the item's or goal's category.
func freeVariants(app core.App) error {
	steps := []struct {
		collection string
		field      core.Field
	}{
		{"categories", &core.JSONField{Name: "variants"}},
		{"items", &core.TextField{Name: "variant", Max: material.MaxVariantLength}},
		{"stock_goals", &core.TextField{Name: "variant", Required: true, Max: material.MaxVariantLength}},
	}
	for _, s := range steps {
		if err := replaceField(app, s.collection, s.field); err != nil {
			return err
		}
	}
	return nil
}

func fixedVariants(app core.App) error {
	allowed := material.MaskVariants()
	steps := []struct {
		collection string
		field      core.Field
	}{
		{"categories", &core.SelectField{Name: "variants", MaxSelect: len(allowed), Values: allowed}},
		{"items", &core.SelectField{Name: "variant", MaxSelect: 1, Values: allowed}},
		{"stock_goals", &core.SelectField{Name: "variant", Required: true, MaxSelect: 1, Values: allowed}},
	}
	for _, s := range steps {
		if err := replaceField(app, s.collection, s.field); err != nil {
			return err
		}
	}
	return nil
}

// replaceField swaps the field of the same name for field, which may be of another type, and keeps
// the stored values: PocketBase cannot change a field's type in place, and removing a field drops its
// column. field is added under a temporary name, the values are copied, then the old field goes.
func replaceField(app core.App, collectionName string, field core.Field) error {
	col, err := app.FindCollectionByNameOrId(collectionName)
	if err != nil {
		return err
	}
	name := field.GetName()
	temp := name + "_next"
	field.SetName(temp)
	col.Fields.Add(field)
	if err := app.Save(col); err != nil {
		return err
	}
	if _, err := app.DB().NewQuery("UPDATE {{" + collectionName + "}} SET [[" + temp + "]] = [[" + name + "]]").Execute(); err != nil {
		return err
	}
	col, err = app.FindCollectionByNameOrId(collectionName)
	if err != nil {
		return err
	}
	col.Fields.RemoveByName(name)
	col.Fields.GetByName(temp).SetName(name)
	return app.Save(col)
}

