package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"

	"github.com/ffneumarkt/intern/backend/internal/material"
)

func init() {
	m.Register(addVariantsAndGoals, removeVariantsAndGoals)
}

// addVariantsAndGoals adds strict selection fields for category variants (e.g. mask mount types),
// item variant, and per-location stock goals per category and variant.
func addVariantsAndGoals(app core.App) error {
	allowed := material.MaskVariants()

	categories, err := app.FindCollectionByNameOrId("categories")
	if err != nil {
		return err
	}
	categories.Fields.Add(&core.SelectField{
		Name:      "variants",
		MaxSelect: len(allowed),
		Values:    material.MaskVariants(),
	})
	if err := app.Save(categories); err != nil {
		return err
	}

	// Backfill an existing "Atemschutzmasken" category with the Dräger FPS 7000 mount variants if none are set yet.
	if masks, err := app.FindFirstRecordByData("categories", "name", "Atemschutzmasken"); err == nil {
		if len(masks.GetStringSlice("variants")) == 0 {
			masks.Set("variants", material.MaskVariants())
			if err := app.Save(masks); err != nil {
				return err
			}
		}
	}

	items, err := app.FindCollectionByNameOrId("items")
	if err != nil {
		return err
	}
	items.Fields.Add(&core.SelectField{
		Name:      "variant",
		MaxSelect: 1,
		Values:    material.MaskVariants(),
	})
	manage := perm("category", "manage")
	retiring := `@request.body.status = "retired"`
	items.UpdateRule = rule(
		unchanged("category"),
		either(unchanged("status"), retiring),
		either(manage, "("+perm("category", "check")+" && "+retiring+" && "+unchanged("name", "serial", "barcode", "manufactured_on", "note", "variant")+")"),
	)
	if err := app.Save(items); err != nil {
		return err
	}

	locations, err := app.FindCollectionByNameOrId("locations")
	if err != nil {
		return err
	}

	stockGoals := core.NewBaseCollection("stock_goals")
	stockGoals.Fields.Add(
		ownedBy("category", categories),
		ownedBy("location", locations),
		&core.SelectField{
			Name:      "variant",
			Required:  true,
			MaxSelect: 1,
			Values:    material.MaskVariants(),
		},
		&core.NumberField{Name: "target", OnlyInt: true, Min: types.Pointer(0.0)},
		created(),
	)
	stockGoals.AddIndex("idx_stock_goals_cat_loc_var", true, "category, location, variant", "")
	canSee := rule(anyLevel("category"))
	stockGoals.ListRule = canSee
	stockGoals.ViewRule = canSee
	stockGoals.CreateRule = rule(manage)
	stockGoals.UpdateRule = rule(manage, unchanged("category", "location", "variant"))
	stockGoals.DeleteRule = rule(manage)
	return app.Save(stockGoals)
}

func removeVariantsAndGoals(app core.App) error {
	if stockGoals, err := app.FindCollectionByNameOrId("stock_goals"); err == nil {
		if err := app.Delete(stockGoals); err != nil {
			return err
		}
	}

	items, err := app.FindCollectionByNameOrId("items")
	if err != nil {
		return err
	}
	items.Fields.RemoveByName("variant")
	manage := perm("category", "manage")
	retiring := `@request.body.status = "retired"`
	items.UpdateRule = rule(
		unchanged("category"),
		either(unchanged("status"), retiring),
		either(manage, "("+perm("category", "check")+" && "+retiring+" && "+unchanged("name", "serial", "barcode", "manufactured_on", "note")+")"),
	)
	if err := app.Save(items); err != nil {
		return err
	}

	categories, err := app.FindCollectionByNameOrId("categories")
	if err != nil {
		return err
	}
	categories.Fields.RemoveByName("variants")
	return app.Save(categories)
}
