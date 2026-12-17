import { content } from '../content'

// The Dräger FPS 7000 mount variants the breathing mask category starts with. Admins name the variants of a
// category themselves; these must match backend/internal/material/variants.go and
// backend/internal/defaults/defaults.json (verified by src/material/variants.test.ts).
export const MASK_VARIANTS = ['5-Punkt', '2-Punkt'] as const
export type MaskVariant = (typeof MASK_VARIANTS)[number]

// Display label from the CMS copy catalog, falling back to the name the admin gave the variant.
export function variantLabel(variant: string): string {
  const labels: Record<string, string> = content.material.variantLabels
  return labels[variant] ?? variant
}
