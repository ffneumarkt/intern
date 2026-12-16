import type { Category, Item, Location, StockGoal } from '../api/material'
import { content } from '../content'

export type StockStatus = 'ok' | 'short' | 'none'

export interface VariantStock {
  variant: string
  actual: number
  defective: number
  target: number
  // Operational items at location up to target (or all actual items when no target is set).
  filled: number
  missing: number
  // Operational items beyond target when a target > 0 is configured.
  excess: number
  status: StockStatus
}

export interface LocationStock {
  location: Location
  rows: VariantStock[]
  unassigned: number
  defectiveUnassigned: number
  totalActual: number
  totalTarget: number
  status: StockStatus
}

export interface StockEvaluation {
  variants: string[]
  locations: LocationStock[]
  hasGoals: boolean
  totals: {
    rows: VariantStock[]
    unassigned: number
    defectiveUnassigned: number
    noLocation: number
    totalActual: number
    totalTarget: number
  }
}

const statusFor = (actual: number, target: number): StockStatus => (target <= 0 ? 'none' : actual >= target ? 'ok' : 'short')

const buildRow = (variant: string, actual: number, defective: number, target: number): VariantStock => ({
  variant,
  actual,
  defective,
  target,
  filled: target > 0 ? Math.min(actual, target) : actual,
  missing: Math.max(0, target - actual),
  excess: target > 0 ? Math.max(0, actual - target) : 0,
  status: statusFor(actual, target),
})

// Locations shown in the per-car chart: all non-default locations (vehicles), plus the default location only if it has a goal.
export const vehicleLocations = (evaluation: StockEvaluation): LocationStock[] =>
  evaluation.locations.filter((l) => !l.location.isDefault || l.totalTarget > 0)

// Reports whether a category participates in stock evaluation and the dashboard chart.
export const hasStock = (category: Pick<Category, 'id' | 'variants'> | undefined, goals: StockGoal[]): boolean =>
  Boolean(category && ((category.variants?.length ?? 0) > 0 || goals.some((g) => g.categoryId === category.id)))
// Evaluates operational (active) stock per location and per variant against configured per-location goals.
// Retired items are excluded; defective and unassigned-variant items are reported separately so they stay visible.
export function evaluateStock(
  items: Item[],
  locations: Location[],
  configuredVariants: string[],
  goals: StockGoal[],
): StockEvaluation {
  const nonRetired = items.filter((i) => i.status !== 'retired')

  // Keep configured variants in order, plus any extra variant already stored on an item or goal.
  const variantSet = new Set<string>(configuredVariants.map((v) => v.trim()).filter(Boolean))
  for (const item of nonRetired) {
    if (item.variant?.trim()) variantSet.add(item.variant.trim())
  }
  for (const g of goals) {
    if (g.variant.trim()) variantSet.add(g.variant.trim())
  }
  const variants = [...variantSet]

  const goalOf = (locationId: string, variant: string) =>
    goals.find((g) => g.locationId === locationId && g.variant === variant)?.target ?? 0

  const perLocation: LocationStock[] = locations.map((location) => {
    const here = nonRetired.filter((i) => i.locationId === location.id)
    const rows: VariantStock[] = variants.map((variant) => {
      const actual = here.filter((i) => i.status === 'active' && i.variant === variant).length
      const defective = here.filter((i) => i.status === 'defective' && i.variant === variant).length
      const target = goalOf(location.id, variant)
      return buildRow(variant, actual, defective, target)
    })
    const unassigned = here.filter((i) => i.status === 'active' && !i.variant?.trim()).length
    const defectiveUnassigned = here.filter((i) => i.status === 'defective' && !i.variant?.trim()).length
    const totalActual = here.filter((i) => i.status === 'active').length
    const totalTarget = rows.reduce((sum, r) => sum + r.target, 0)
    const status: StockStatus = rows.some((r) => r.status === 'short') ? 'short' : totalTarget > 0 ? 'ok' : 'none'
    return { location, rows, unassigned, defectiveUnassigned, totalActual, totalTarget, status }
  })

  // Locations with goals first, then other operational locations, then the default workshop last.
  perLocation.sort((a, b) => {
    const aHasGoal = a.totalTarget > 0 ? 0 : 1
    const bHasGoal = b.totalTarget > 0 ? 0 : 1
    if (aHasGoal !== bHasGoal) return aHasGoal - bHasGoal
    if (a.location.isDefault !== b.location.isDefault) return Number(a.location.isDefault) - Number(b.location.isDefault)
    return a.location.name.localeCompare(b.location.name, content.site.app.sortLocale)
  })

  const totalRows: VariantStock[] = variants.map((variant) => {
    const actual = nonRetired.filter((i) => i.status === 'active' && i.variant === variant).length
    const defective = nonRetired.filter((i) => i.status === 'defective' && i.variant === variant).length
    const target = perLocation.reduce((sum, l) => sum + (l.rows.find((r) => r.variant === variant)?.target ?? 0), 0)
    return buildRow(variant, actual, defective, target)
  })

  const knownLocationIds = new Set(locations.map((l) => l.id))
  const noLocation = nonRetired.filter((i) => i.status === 'active' && (!i.locationId || !knownLocationIds.has(i.locationId))).length
  const unassigned = nonRetired.filter((i) => i.status === 'active' && !i.variant?.trim()).length
  const defectiveUnassigned = nonRetired.filter((i) => i.status === 'defective' && !i.variant?.trim()).length
  const totalActual = nonRetired.filter((i) => i.status === 'active').length
  const totalTarget = totalRows.reduce((sum, r) => sum + r.target, 0)

  return {
    variants,
    locations: perLocation,
    hasGoals: totalTarget > 0,
    totals: {
      rows: totalRows,
      unassigned,
      defectiveUnassigned,
      noLocation,
      totalActual,
      totalTarget,
    },
  }
}
