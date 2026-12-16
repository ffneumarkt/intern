package material

import "slices"

// Allowed mount variants for Dräger FPS 7000 breathing masks (5-point harness vs. 2-point helmet mount).
// Keep aligned with backend/internal/defaults/defaults.json and web/src/material/variants.ts.
const (
	Variant5Point = "5-Punkt"
	Variant2Point = "2-Punkt"
)

// MaskVariants returns a fresh copy of the supported mount variants in display order.
func MaskVariants() []string {
	return []string{Variant5Point, Variant2Point}
}

// ValidVariant reports whether v is one of the known mount variants.
func ValidVariant(v string) bool {
	return slices.Contains(MaskVariants(), v)
}
