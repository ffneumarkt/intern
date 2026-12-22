package material

import (
	"encoding/json"
	"errors"
	"strings"

	validation "github.com/go-ozzo/ozzo-validation/v4"
	"github.com/pocketbase/pocketbase/core"

	"github.com/ffneumarkt/intern/backend/internal/due"
)

// Limits for the care steps an admin sets on a category.
const (
	MaxCareSteps       = 10
	MaxCareStepText    = 40
	MaxCareStepWaitDay = 365
)

// careStep is how a step is stored in categories.care_steps.
type careStep struct {
	ID    string `json:"id"`
	Kind  string `json:"kind"`
	Label string `json:"label"`
	Done  string `json:"done,omitempty"`
	Days  int    `json:"days,omitempty"`
}

// MaskCareSteps returns the default steps of breathing masks after a use: wash, then dry for a day.
func MaskCareSteps() []due.CareStep {
	return []due.CareStep{
		{ID: "waschen", Kind: "action", Label: "Zu waschen", Done: "Gewaschen"},
		{ID: "trocknen", Kind: "wait", Label: "Trocknet", Days: 1},
	}
}

// CareSteps returns a category's care steps in order; a list the hook never stored reads as none.
func CareSteps(category *core.Record) []due.CareStep {
	steps, err := parseCareSteps(category.Get("care_steps"))
	if err != nil {
		return nil
	}
	return steps
}

// validateCareSteps accepts an ordered list of action and wait steps and stores it trimmed.
func validateCareSteps(e *core.RecordEvent) error {
	steps, err := parseCareSteps(e.Record.Get("care_steps"))
	if err != nil {
		return validation.Errors{"care_steps": validation.NewError("validation_invalid_care_steps", err.Error())}
	}
	stored := make([]careStep, 0, len(steps))
	for _, s := range steps {
		stored = append(stored, careStep(s))
	}
	e.Record.Set("care_steps", stored)
	return e.Next()
}

func parseCareSteps(value any) ([]due.CareStep, error) {
	raw, err := json.Marshal(value)
	if err != nil {
		return nil, err
	}
	var list []careStep
	if string(raw) != "null" && string(raw) != `""` {
		if err := json.Unmarshal(raw, &list); err != nil {
			// A JSON field holds its value as raw JSON; a plain string arrives quoted.
			var text string
			if json.Unmarshal(raw, &text) != nil || json.Unmarshal([]byte(text), &list) != nil {
				return nil, errors.New("care steps must be a list of steps")
			}
		}
	}
	if len(list) > MaxCareSteps {
		return nil, errors.New("too many care steps")
	}
	steps := make([]due.CareStep, 0, len(list))
	seen := map[string]bool{}
	for _, s := range list {
		step := due.CareStep{ID: strings.TrimSpace(s.ID), Kind: s.Kind, Label: strings.TrimSpace(s.Label)}
		switch {
		case step.ID == "" || len(step.ID) > MaxCareStepText:
			return nil, errors.New("every care step needs an id")
		case seen[step.ID]:
			return nil, errors.New("care step ids must be distinct")
		case step.Label == "" || len([]rune(step.Label)) > MaxCareStepText:
			return nil, errors.New("every care step needs a label")
		}
		switch s.Kind {
		case "action":
			step.Done = strings.TrimSpace(s.Done)
			if step.Done == "" || len([]rune(step.Done)) > MaxCareStepText {
				return nil, errors.New("an action step needs a done text")
			}
		case "wait":
			if s.Days < 1 || s.Days > MaxCareStepWaitDay {
				return nil, errors.New("a wait step needs 1 to 365 days")
			}
			step.Days = s.Days
		default:
			return nil, errors.New("a care step is an action or a wait")
		}
		seen[step.ID] = true
		steps = append(steps, step)
	}
	return steps, nil
}

// prepareCare accepts only an action step the item's category has now, and keeps its done text, so
// the history still reads right after the step is renamed or removed.
func prepareCare(e *core.RecordEvent) error {
	unknown := validation.Errors{"step": validation.NewError("validation_unknown_care_step", "not an action step of the category")}
	item, err := e.App.FindRecordById("items", e.Record.GetString("item"))
	if err != nil {
		return validation.Errors{"item": validation.NewError("validation_missing_item", "item not found")}
	}
	category, err := e.App.FindRecordById("categories", item.GetString("category"))
	if err != nil {
		return unknown
	}
	for _, step := range CareSteps(category) {
		if step.ID == e.Record.GetString("step") && step.Kind == "action" {
			e.Record.Set("step_done", step.Done)
			return e.Next()
		}
	}
	return unknown
}
