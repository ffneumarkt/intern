package material

import (
	"encoding/json"
	"errors"
	"strings"

	validation "github.com/go-ozzo/ozzo-validation/v4"
	"github.com/pocketbase/pocketbase/core"
)

// The Dräger FPS 7000 mount variants (5-point harness vs. 2-point helmet mount), set up for the
// breathing mask category by default. Admins name the variants of any category themselves.
// Keep aligned with backend/internal/defaults/defaults.json.
const (
	Variant5Point = "5-Punkt"
	Variant2Point = "2-Punkt"
)

// Limits for the variants an admin names on a category.
const (
	MaxVariantLength = 40
	MaxVariants      = 20
)

// MaskVariants returns a fresh copy of the mask mount variants in display order.
func MaskVariants() []string {
	return []string{Variant5Point, Variant2Point}
}

// validateCategoryVariants accepts a list of distinct, non-empty variant names and stores them trimmed.
func validateCategoryVariants(e *core.RecordEvent) error {
	names, err := variantNames(e.Record.Get("variants"))
	if err != nil {
		return validation.Errors{"variants": validation.NewError("validation_invalid_variants", err.Error())}
	}
	e.Record.Set("variants", names)
	return e.Next()
}

func variantNames(value any) ([]string, error) {
	raw, err := json.Marshal(value)
	if err != nil {
		return nil, err
	}
	var list []any
	if string(raw) != "null" {
		if err := json.Unmarshal(raw, &list); err != nil {
			// A JSON field holds its value as raw JSON; a plain string arrives quoted.
			var text string
			if json.Unmarshal(raw, &text) != nil || json.Unmarshal([]byte(text), &list) != nil {
				return nil, errors.New("variants must be a list of names")
			}
		}
	}
	if len(list) > MaxVariants {
		return nil, errors.New("too many variants")
	}
	names := make([]string, 0, len(list))
	for _, v := range list {
		s, ok := v.(string)
		if !ok {
			return nil, errors.New("variants must be a list of names")
		}
		s = strings.TrimSpace(s)
		switch {
		case s == "":
			return nil, errors.New("variant names must not be empty")
		case len([]rune(s)) > MaxVariantLength:
			return nil, errors.New("variant name is too long")
		}
		for _, n := range names {
			if strings.EqualFold(n, s) {
				return nil, errors.New("variant names must be distinct")
			}
		}
		names = append(names, s)
	}
	return names, nil
}
