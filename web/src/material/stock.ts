import type { Category, Item, Location, StockGoal } from '../api/material'
import { content } from '../content'

export type StockStatus = 'ok' | 'short' | 'none'

export interface VariantStock {
  variant: string
  // Valid items only: not defective and not overdue.
  actual: number
  defective: number
  // Active items past a due date.
  overdue: number
  // Active items in their care steps after a use (washing, drying, waiting for the check).
  care: number
  // Defective, overdue and care items: they count as missing and must not be used.
  unusable: number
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
  // Unusable items at the location, with or without a variant.
  unusable: number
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

const validStates: ReadonlySet<Item['dueState']> = new Set(['ok', 'dueSoon', 'dueToday'])
const careStates: ReadonlySet<Item['dueState']> = new Set(['care', 'waiting', 'toCheck'])

// An item that may be used: active, not overdue and not in its care steps (due soon or today still is).
export const isValid = (item: Item): boolean => item.status === 'active' && validStates.has(item.dueState)

// An item that is still there but must not be used.
export const isUnusable = (item: Item): boolean => item.status === 'defective' || (item.status === 'active' && !isValid(item))

const buildRow = (variant: string, actual: number, defective: number, overdue: number, care: number, target: number): VariantStock => ({
  variant,
  actual,
  defective,
  overdue,
  care,
  unusable: defective + overdue + care,
  target,
  filled: target > 0 ? Math.min(actual, target) : actual,
  missing: Math.max(0, target - actual),
  excess: target > 0 ? Math.max(0, actual - target) : 0,
  status: statusFor(actual, target),
})

const countDefective = (items: Item[]) => items.filter((i) => i.status === 'defective').length
const countOverdue = (items: Item[]) => items.filter((i) => i.status === 'active' && i.dueState === 'overdue').length
const countCare = (items: Item[]) => items.filter((i) => i.status === 'active' && careStates.has(i.dueState)).length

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
      const ofVariant = here.filter((i) => i.variant === variant)
      const target = goalOf(location.id, variant)
      return buildRow(variant, ofVariant.filter(isValid).length, countDefective(ofVariant), countOverdue(ofVariant), countCare(ofVariant), target)
    })
    const unusable = here.filter(isUnusable).length
    const unassigned = here.filter((i) => isValid(i) && !i.variant?.trim()).length
    const defectiveUnassigned = here.filter((i) => i.status === 'defective' && !i.variant?.trim()).length
    const totalActual = here.filter(isValid).length
    const totalTarget = rows.reduce((sum, r) => sum + r.target, 0)
    const status: StockStatus = rows.some((r) => r.status === 'short') ? 'short' : totalTarget > 0 ? 'ok' : 'none'
    return { location, rows, unusable, unassigned, defectiveUnassigned, totalActual, totalTarget, status }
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
    const ofVariant = nonRetired.filter((i) => i.variant === variant)
    const target = perLocation.reduce((sum, l) => sum + (l.rows.find((r) => r.variant === variant)?.target ?? 0), 0)
    return buildRow(variant, ofVariant.filter(isValid).length, countDefective(ofVariant), countOverdue(ofVariant), countCare(ofVariant), target)
  })

  const knownLocationIds = new Set(locations.map((l) => l.id))
  const noLocation = nonRetired.filter((i) => isValid(i) && (!i.locationId || !knownLocationIds.has(i.locationId))).length
  const unassigned = nonRetired.filter((i) => isValid(i) && !i.variant?.trim()).length
  const defectiveUnassigned = nonRetired.filter((i) => i.status === 'defective' && !i.variant?.trim()).length
  const totalActual = nonRetired.filter(isValid).length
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

export interface VehicleCategory {
  category: Pick<Category, 'id' | 'name' | 'variants'>
  stock: LocationStock
}

export interface VehicleStock {
  location: Location
  categories: VehicleCategory[]
  // Gaps against the goals and unusable items, summed over the categories.
  missing: number
  unusable: number
  hasGoals: boolean
}

// The stock of every stock category, per vehicle: the non-default locations by name, then the default location
// when it has a goal. `unplaced` counts the non-retired stock items without a known location.
export function stockByLocation(
  categories: Pick<Category, 'id' | 'name' | 'variants'>[],
  items: Item[],
  locations: Location[],
  goals: StockGoal[],
): { vehicles: VehicleStock[]; unplaced: number } {
  const stockCategories = categories.filter((c) => hasStock(c, goals))
  const evaluations = stockCategories.map((category) => ({
    category,
    evaluation: evaluateStock(
      items.filter((i) => i.categoryId === category.id),
      locations,
      category.variants ?? [],
      goals.filter((g) => g.categoryId === category.id),
    ),
  }))
  const known = new Set(locations.map((l) => l.id))
  const unplaced = items.filter(
    (i) => i.status !== 'retired' && stockCategories.some((c) => c.id === i.categoryId) && (!i.locationId || !known.has(i.locationId)),
  ).length
  const vehicles = locations
    .map((location): VehicleStock => {
      const parts = evaluations.map(({ category, evaluation }) => ({
        category,
        stock: evaluation.locations.find((l) => l.location.id === location.id)!,
      }))
      return {
        location,
        categories: parts,
        missing: parts.reduce((n, p) => n + p.stock.rows.reduce((m, r) => m + r.missing, 0), 0),
        unusable: parts.reduce((n, p) => n + p.stock.unusable, 0),
        hasGoals: parts.some((p) => p.stock.totalTarget > 0),
      }
    })
    .filter((v) => v.categories.length > 0)
    .sort((a, b) =>
      a.location.isDefault !== b.location.isDefault
        ? Number(a.location.isDefault) - Number(b.location.isDefault)
        : a.location.name.localeCompare(b.location.name, content.site.app.sortLocale),
    )
  return { vehicles, unplaced }
}

// Valid items of one category (`items`) and variant that can fill a gap at `locationId`: those at the default
// location first, then from vehicles with more than their goal, at most their excess each.
export function available(variant: string, locationId: string, evaluation: StockEvaluation, items: Item[]): Item[] {
  const candidates = (id: string) => items.filter((i) => i.locationId === id && i.variant === variant && isValid(i))
  const result: Item[] = []
  const others = evaluation.locations.filter((l) => l.location.id !== locationId)
  for (const l of others.filter((l) => l.location.isDefault)) result.push(...candidates(l.location.id))
  for (const l of others.filter((l) => !l.location.isDefault)) {
    const excess = l.rows.find((r) => r.variant === variant)?.excess ?? 0
    if (excess > 0) result.push(...candidates(l.location.id).slice(0, excess))
  }
  return result
}
