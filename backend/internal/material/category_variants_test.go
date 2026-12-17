package material_test

import (
	"slices"
	"strings"
	"testing"

	"github.com/ffneumarkt/intern/backend/internal/testenv"
)

func TestCategoryVariantsAreFreeText(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	rlf := testenv.Create(t, app, "locations", map[string]any{"name": "RLF"})

	// Admins name the variants themselves; surrounding spaces are trimmed.
	w.CategoryA.Set("variants", []string{"Größe S", " Größe M "})
	if err := app.Save(w.CategoryA); err != nil {
		t.Fatalf("free-text variants rejected: %v", err)
	}
	reloaded, err := app.FindRecordById("categories", w.CategoryA.Id)
	if err != nil {
		t.Fatal(err)
	}
	if got := reloaded.GetStringSlice("variants"); !slices.Equal(got, []string{"Größe S", "Größe M"}) {
		t.Fatalf("variants = %q", got)
	}

	// Items and stock goals take any variant the category lists, and only those.
	w.ItemA.Set("variant", "Größe M")
	if err := app.Save(w.ItemA); err != nil {
		t.Fatalf("item variant rejected: %v", err)
	}
	testenv.Create(t, app, "stock_goals", map[string]any{
		"category": w.CategoryA.Id, "location": rlf.Id, "variant": "Größe S", "target": 3,
	})
	w.ItemA.Set("variant", "Größe XL")
	if field := rejectedField(t, app.Save(w.ItemA)); field != "variant" {
		t.Fatalf("unknown item variant: rejected field = %q, want variant", field)
	}

	for name, value := range map[string]any{
		"empty name":     []string{"Größe S", "  "},
		"duplicate":      []string{"Größe S", "Größe S "},
		"too long":       []string{strings.Repeat("x", 41)},
		"not a string":   []any{"Größe S", 3},
		"not a list":     "Größe S",
		"too many items": slices.Repeat([]string{"x"}, 21),
	} {
		t.Run(name, func(t *testing.T) {
			category, err := app.FindRecordById("categories", w.CategoryA.Id)
			if err != nil {
				t.Fatal(err)
			}
			category.Set("variants", value)
			if field := rejectedField(t, app.Save(category)); field != "variants" {
				t.Fatalf("rejected field = %q, want variants", field)
			}
		})
	}
}
