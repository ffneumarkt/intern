package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"

	"github.com/ffneumarkt/intern/backend/internal/material"
)

func init() {
	m.Register(addCareSteps, removeCareSteps)
}

// addCareSteps lets a category list the steps an item goes through after a use (a mask is washed,
// then dries for a day) and records the action steps in care. Like uses, anyone with a level in the
// category records them in their own name; care entries are history and never change.
func addCareSteps(app core.App) error {
	categories, err := app.FindCollectionByNameOrId("categories")
	if err != nil {
		return err
	}
	categories.Fields.Add(&core.JSONField{Name: "care_steps"})
	if err := app.Save(categories); err != nil {
		return err
	}
	if masks, err := app.FindFirstRecordByData("categories", "name", "Atemschutzmasken"); err == nil {
		if len(material.CareSteps(masks)) == 0 {
			masks.Set("care_steps", material.MaskCareSteps())
			if err := app.Save(masks); err != nil {
				return err
			}
		}
	}

	items, err := app.FindCollectionByNameOrId("items")
	if err != nil {
		return err
	}
	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		return err
	}
	care := core.NewBaseCollection("care")
	care.Fields.Add(
		reference("item", items),
		&core.TextField{Name: "step", Required: true, Max: material.MaxCareStepText},
		&core.TextField{Name: "step_done", Max: material.MaxCareStepText},
		&core.DateField{Name: "date", Required: true},
		reference("done_by", users),
		created(),
	)
	care.ListRule = rule(anyLevel("item.category"))
	care.ViewRule = rule(anyLevel("item.category"))
	care.CreateRule = rule(anyLevel("item.category"), `@request.body.done_by = @request.auth.id`, `item.status != "retired"`)
	return app.Save(care)
}

func removeCareSteps(app core.App) error {
	care, err := app.FindCollectionByNameOrId("care")
	if err != nil {
		return err
	}
	if err := app.Delete(care); err != nil {
		return err
	}
	categories, err := app.FindCollectionByNameOrId("categories")
	if err != nil {
		return err
	}
	categories.Fields.RemoveByName("care_steps")
	return app.Save(categories)
}
