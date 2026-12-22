import { describe, expect, it } from 'vitest'
import type { Item, Location, StockGoal } from '../api/material'
import { available, evaluateStock, hasStock, isUnusable, isValid, stockByLocation, vehicleLocations } from './stock'

const loc = (id: string, name: string, position: number, isDefault = false): Location => ({ id, name, position, isDefault })

const mask = (
  id: string,
  locationId: string | undefined,
  variant?: string,
  status: Item['status'] = 'active',
): Item => ({
  id,
  categoryId: 'masken',
  name: `Maske ${id}`,
  variant,
  locationId,
  status,
  dueState: 'ok',
  dues: [],
})

const goal = (locationId: string, variant: string, target: number): StockGoal => ({
  id: `g-${locationId}-${variant}`,
  categoryId: 'masken',
  locationId,
  variant,
  target,
})

const locations = [loc('werkstatt', 'AS-Werkstatt', 3, true), loc('last', 'LAST', 1), loc('rlf', 'RLF', 2)]
const variants = ['5-Punkt', '2-Punkt']

describe('evaluateStock', () => {
  it('evaluates actual counts against per-location, per-type goals and ignores retired masks', () => {
    const items = [
      // RLF: 5x 5-Punkt active, 1x 5-Punkt defective, 7x 2-Punkt active
      ...Array.from({ length: 5 }, (_, i) => mask(`r5-${i}`, 'rlf', '5-Punkt')),
      mask('r5-def', 'rlf', '5-Punkt', 'defective'),
      ...Array.from({ length: 7 }, (_, i) => mask(`r2-${i}`, 'rlf', '2-Punkt')),
      // LAST: 3x 5-Punkt active, 2x 2-Punkt active
      ...Array.from({ length: 3 }, (_, i) => mask(`l5-${i}`, 'last', '5-Punkt')),
      ...Array.from({ length: 2 }, (_, i) => mask(`l2-${i}`, 'last', '2-Punkt')),
      // Werkstatt: 2x 5-Punkt active, 1x unassigned active, 1x retired
      mask('w1', 'werkstatt', '5-Punkt'),
      mask('w2', 'werkstatt', '5-Punkt'),
      mask('w-none', 'werkstatt', undefined),
      mask('w-ret', 'werkstatt', '5-Punkt', 'retired'),
    ]
    const goals = [
      goal('rlf', '5-Punkt', 7),
      goal('rlf', '2-Punkt', 7),
      goal('last', '5-Punkt', 3),
      goal('last', '2-Punkt', 3),
    ]

    const result = evaluateStock(items, locations, variants, goals)

    // Locations with goals come before locations without goals; workshop comes last.
    expect(result.locations.map((l) => l.location.name)).toEqual(['LAST', 'RLF', 'AS-Werkstatt'])

    const rlf = result.locations.find((l) => l.location.id === 'rlf')!
    expect(rlf.status).toBe('short')
    expect(rlf.rows).toEqual([
      { variant: '5-Punkt', actual: 5, defective: 1, overdue: 0, care: 0, unusable: 1, target: 7, filled: 5, missing: 2, excess: 0, status: 'short' },
      { variant: '2-Punkt', actual: 7, defective: 0, overdue: 0, care: 0, unusable: 0, target: 7, filled: 7, missing: 0, excess: 0, status: 'ok' },
    ])

    const last = result.locations.find((l) => l.location.id === 'last')!
    expect(last.status).toBe('short')
    expect(last.rows).toEqual([
      { variant: '5-Punkt', actual: 3, defective: 0, overdue: 0, care: 0, unusable: 0, target: 3, filled: 3, missing: 0, excess: 0, status: 'ok' },
      { variant: '2-Punkt', actual: 2, defective: 0, overdue: 0, care: 0, unusable: 0, target: 3, filled: 2, missing: 1, excess: 0, status: 'short' },
    ])

    const werkstatt = result.locations.find((l) => l.location.id === 'werkstatt')!
    expect(werkstatt.status).toBe('none')
    expect(werkstatt.unassigned).toBe(1)
    expect(werkstatt.rows).toEqual([
      { variant: '5-Punkt', actual: 2, defective: 0, overdue: 0, care: 0, unusable: 0, target: 0, filled: 2, missing: 0, excess: 0, status: 'none' },
      { variant: '2-Punkt', actual: 0, defective: 0, overdue: 0, care: 0, unusable: 0, target: 0, filled: 0, missing: 0, excess: 0, status: 'none' },
    ])

    expect(result.hasGoals).toBe(true)
    expect(result.totals.unassigned).toBe(1)
    expect(result.totals.rows).toEqual([
      { variant: '5-Punkt', actual: 10, defective: 1, overdue: 0, care: 0, unusable: 1, target: 10, filled: 10, missing: 0, excess: 0, status: 'ok' },
      { variant: '2-Punkt', actual: 9, defective: 0, overdue: 0, care: 0, unusable: 0, target: 10, filled: 9, missing: 1, excess: 0, status: 'short' },
    ])
  })

  it('marks a location ok when every variant meets or exceeds its goal and computes excess above target', () => {
    const items = [
      ...Array.from({ length: 3 }, (_, i) => mask(`a-${i}`, 'last', '5-Punkt')),
      ...Array.from({ length: 5 }, (_, i) => mask(`b-${i}`, 'last', '2-Punkt')),
    ]
    const goals = [goal('last', '5-Punkt', 3), goal('last', '2-Punkt', 3)]

    const result = evaluateStock(items, locations, variants, goals)
    const last = result.locations.find((l) => l.location.id === 'last')!
    expect(last.status).toBe('ok')
    expect(last.rows).toEqual([
      { variant: '5-Punkt', actual: 3, defective: 0, overdue: 0, care: 0, unusable: 0, target: 3, filled: 3, missing: 0, excess: 0, status: 'ok' },
      { variant: '2-Punkt', actual: 5, defective: 0, overdue: 0, care: 0, unusable: 0, target: 3, filled: 3, missing: 0, excess: 2, status: 'ok' },
    ])
  })

  it('selects vehicle (non-default) locations for the car chart, plus default only if it has a goal', () => {
    const plain = evaluateStock([], locations, variants, [goal('rlf', '5-Punkt', 7)])
    expect(vehicleLocations(plain).map((l) => l.location.name)).toEqual(['RLF', 'LAST'])

    const withWorkshopGoal = evaluateStock([], locations, variants, [goal('werkstatt', '5-Punkt', 2)])
    expect(vehicleLocations(withWorkshopGoal).map((l) => l.location.name)).toEqual(['AS-Werkstatt', 'LAST', 'RLF'])
  })

  it('tracks active items with no location separately', () => {
    const items = [mask('x1', undefined, '5-Punkt')]
    const result = evaluateStock(items, locations, variants, [])
    expect(result.totals.noLocation).toBe(1)
    expect(result.hasGoals).toBe(false)
  })

  it('reports whether a category participates in stock evaluation', () => {
    expect(hasStock({ id: 'masken', variants: ['5-Punkt', '2-Punkt'] }, [])).toBe(true)
    expect(hasStock({ id: 'la' }, [])).toBe(false)
    expect(hasStock({ id: 'masken' }, [goal('rlf', '5-Punkt', 7)])).toBe(true)
    expect(hasStock(undefined, [goal('rlf', '5-Punkt', 7)])).toBe(false)
  })
})

describe('valid stock', () => {
  const at = (id: string, locationId: string, extra: Partial<Item> = {}): Item => ({ ...mask(id, locationId, '5-Punkt'), ...extra })

  it('counts only valid masks to the Soll and reports overdue and defective ones as unusable', () => {
    const items = [
      at('ok', 'rlf'),
      at('soon', 'rlf', { dueState: 'dueSoon' }),
      at('today', 'rlf', { dueState: 'dueToday' }),
      at('over', 'rlf', { dueState: 'overdue' }),
      at('def', 'rlf', { status: 'defective' }),
      at('noVariant', 'rlf', { variant: undefined, dueState: 'overdue' }),
    ]
    const rlf = evaluateStock(items, locations, variants, [goal('rlf', '5-Punkt', 5)]).locations.find((l) => l.location.id === 'rlf')!
    const row = rlf.rows.find((r) => r.variant === '5-Punkt')!
    expect(row).toMatchObject({ actual: 3, overdue: 1, defective: 1, unusable: 2, missing: 2, status: 'short' })
    expect(rlf.unusable).toBe(3)
    expect(rlf.totalActual).toBe(3)
  })

  it('counts masks in their care steps as unusable, not to the Soll', () => {
    const items = [
      at('ok', 'rlf'),
      at('care', 'rlf', { dueState: 'care' }),
      at('wait', 'rlf', { dueState: 'waiting' }),
      at('check', 'rlf', { dueState: 'toCheck' }),
    ]
    const rlf = evaluateStock(items, locations, variants, [goal('rlf', '5-Punkt', 2)]).locations.find((l) => l.location.id === 'rlf')!
    const row = rlf.rows.find((r) => r.variant === '5-Punkt')!
    expect(row).toMatchObject({ actual: 1, overdue: 0, care: 3, unusable: 3, missing: 1 })
    expect(rlf.unusable).toBe(3)
  })

  it('tells items in their care steps as unusable', () => {
    for (const dueState of ['care', 'waiting', 'toCheck'] as const) {
      expect(isValid(at('a', 'rlf', { dueState }))).toBe(false)
      expect(isUnusable(at('a', 'rlf', { dueState }))).toBe(true)
    }
  })

  it('tells valid from unusable items', () => {
    expect(isValid(at('a', 'rlf'))).toBe(true)
    expect(isValid(at('a', 'rlf', { dueState: 'dueToday' }))).toBe(true)
    expect(isValid(at('a', 'rlf', { dueState: 'overdue' }))).toBe(false)
    expect(isUnusable(at('a', 'rlf', { dueState: 'overdue' }))).toBe(true)
    expect(isUnusable(at('a', 'rlf', { status: 'defective' }))).toBe(true)
    expect(isUnusable(at('a', 'rlf', { status: 'retired', dueState: 'overdue' }))).toBe(false)
  })
})

describe('stockByLocation', () => {
  const masks = { id: 'masken', name: 'Atemschutzmasken', variants }
  const plain = { id: 'flaschen', name: 'Flaschen' }

  it('groups the stock categories per vehicle, in the order of the locations, with or without a goal', () => {
    const items = [
      mask('a', 'rlf', '5-Punkt'),
      { ...mask('b', 'rlf', '5-Punkt'), dueState: 'overdue' as const },
      mask('c', 'last', '2-Punkt'),
      mask('d', undefined, '2-Punkt'),
      { ...mask('e', 'rlf'), categoryId: 'flaschen' },
    ]
    const { vehicles, unplaced } = stockByLocation([masks, plain], items, locations, [goal('rlf', '5-Punkt', 3)])
    expect(vehicles.map((v) => v.location.name)).toEqual(['LAST', 'RLF', 'AS-Werkstatt'])
    const rlf = vehicles[1]
    expect(rlf.categories.map((c) => c.category.id)).toEqual(['masken'])
    expect(rlf).toMatchObject({ missing: 2, unusable: 1, hasGoals: true })
    expect(vehicles[0]).toMatchObject({ missing: 0, unusable: 0, hasGoals: false })
    expect(unplaced).toBe(1)
  })

  it('follows a changed order, the workshop included', () => {
    const position: Record<string, number> = { rlf: 1, werkstatt: 2, last: 3 }
    const ordered = locations.map((l) => ({ ...l, position: position[l.id] }))
    const names = ['RLF', 'AS-Werkstatt', 'LAST']
    expect(stockByLocation([masks], [], ordered, []).vehicles.map((v) => v.location.name)).toEqual(names)
    expect(evaluateStock([], ordered, variants, []).locations.map((l) => l.location.name)).toEqual(names)
  })
})

describe('available', () => {
  it('offers valid masks of the variant from the workshop first, then from vehicles with excess, capped at the excess', () => {
    const items = [
      mask('w1', 'werkstatt', '5-Punkt'),
      { ...mask('w2', 'werkstatt', '5-Punkt'), dueState: 'overdue' as const },
      mask('w3', 'werkstatt', '2-Punkt'),
      mask('l1', 'last', '5-Punkt'),
      mask('l2', 'last', '5-Punkt'),
      mask('l3', 'last', '5-Punkt'),
      mask('r1', 'rlf', '5-Punkt'),
    ]
    const goals = [goal('last', '5-Punkt', 2), goal('rlf', '5-Punkt', 3)]
    const evaluation = evaluateStock(items, locations, variants, goals)
    expect(available('5-Punkt', 'rlf', evaluation, items).map((i) => i.id)).toEqual(['w1', 'l1'])
  })
})
