import { content } from '../content'

// Schema enum values for Dräger FPS 7000 breathing mask mount variants.
// Must match backend/internal/material/variants.go and backend/internal/defaults/defaults.json
// (verified by src/material/variants.test.ts).
export const MASK_VARIANTS = ['5-Punkt', '2-Punkt'] as const
export type MaskVariant = (typeof MASK_VARIANTS)[number]

// Display label from the CMS copy catalog, falling back to the raw schema key.
export function variantLabel(variant: string): string {
  const labels: Record<string, string> = content.material.variantLabels
  return labels[variant] ?? variant
}
