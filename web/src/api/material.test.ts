import { afterEach, describe, expect, it, vi } from 'vitest'
import { listCategories, listCheckTypes, listHistory, listItems, listLocations, listStockGoals, saveLocationOrder, saveStockGoals } from './material'

const list = (items: object[]) => ({ page: 1, perPage: 1000, totalItems: items.length, totalPages: 1, items })

function serve(routes: Record<string, object>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const path = Object.keys(routes).find((route) => String(url).includes(route))
      if (!path) throw new Error(`unexpected request ${url}`)
      return new Response(JSON.stringify(routes[path]), { status: 200 })
    }),
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('listItems', () => {
  it('names dues after their check type and kind', async () => {
    serve({
      '/api/material/due': {
        items: [
          {
            id: 'i1',
            categoryId: 'c1',
            name: 'Maske 01',
            status: 'defective',
            state: 'overdue',
            dues: [
              { kind: 'defect', date: '2026-10-01', state: 'overdue' },
              { kind: 'check', checkTypeId: 't1', date: '2026-10-02', state: 'overdue' },
              { kind: 'endOfLife', date: '2027-01-01', state: 'ok' },
            ],
          },
        ],
      },
      '/api/collections/check_types/records': list([
        { id: 't1', category: 'c1', name: 'Maskenprüfung', interval_months: 12, after_use: true, also_satisfies: [] },
      ]),
    })
    const [item] = await listItems()
    expect(item.dueState).toBe('overdue')
    expect(item.dues.map((d) => d.label)).toEqual(['Mangel', 'Maskenprüfung', 'Lebensdauer'])
  })
})

describe('listCategories and listStockGoals', () => {
  it('reads configured variants on categories', async () => {
    serve({
      '/api/collections/categories/records': list([
        { id: 'c1', name: 'Atemschutzmasken', max_service_life_years: 15, due_soon_days: 30, variants: ['5-Punkt', '2-Punkt'] },
        { id: 'c2', name: 'Lungenautomaten', max_service_life_years: 0, variants: null },
      ]),
    })
    expect(await listCategories()).toEqual([
      { id: 'c1', name: 'Atemschutzmasken', maxServiceLifeYears: 15, dueSoonDays: 30, variants: ['5-Punkt', '2-Punkt'] },
      { id: 'c2', name: 'Lungenautomaten', maxServiceLifeYears: undefined },
    ])
  })

  it('reads per-location stock goals', async () => {
    serve({
      '/api/collections/stock_goals/records': list([
        { id: 'g1', category: 'c1', location: 'rlf', variant: '5-Punkt', target: 7 },
      ]),
    })
    expect(await listStockGoals()).toEqual([
      { id: 'g1', categoryId: 'c1', locationId: 'rlf', variant: '5-Punkt', target: 7 },
    ])
  })

  it('replaces stock goals atomically via PUT /api/material/categories/{id}/goals', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)

    await saveStockGoals('c1', [
      { locationId: 'rlf', variant: '5-Punkt', target: 7 },
      { locationId: 'last', variant: '2-Punkt', target: 3 },
    ])

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('/api/material/categories/c1/goals')
    expect(init.method).toBe('PUT')
    expect(JSON.parse(String(init.body))).toEqual({
      goals: [
        { locationId: 'rlf', variant: '5-Punkt', target: 7 },
        { locationId: 'last', variant: '2-Punkt', target: 3 },
      ],
    })
  })
})

describe('locations', () => {
  it('lists the default first and the others by position', async () => {
    serve({
      '/api/collections/locations/records': list([
        { id: 'last', name: 'LAST', is_default: false, position: 3 },
        { id: 'w', name: 'AS-Werkstatt', is_default: true, position: 2 },
        { id: 'rlf', name: 'RLF', is_default: false, position: 1 },
      ]),
    })
    expect(await listLocations()).toEqual([
      { id: 'w', name: 'AS-Werkstatt', isDefault: true, position: 2 },
      { id: 'rlf', name: 'RLF', isDefault: false, position: 1 },
      { id: 'last', name: 'LAST', isDefault: false, position: 3 },
    ])
  })

  it('saves the whole order at once', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    await saveLocationOrder(['rlf', 'w'])
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('/api/material/locations/order')
    expect(init.method).toBe('PUT')
    expect(JSON.parse(String(init.body))).toEqual({ ids: ['rlf', 'w'] })
  })
})

describe('listCheckTypes', () => {
  it('reads the default flag', async () => {
    serve({
      '/api/collections/check_types/records': list([
        { id: 't1', category: 'c1', name: 'prüfen', interval_months: 0, after_use: true, is_default: true, also_satisfies: [] },
      ]),
    })
    expect((await listCheckTypes())[0].isDefault).toBe(true)
  })
})

describe('listHistory', () => {
  it('merges uses, checks, moves and care, newest first', async () => {
    serve({
      '/api/collections/uses/records': list([
        {
          id: 'u1',
          date: '2026-10-21 00:00:00.000Z',
          kind: 'operation',
          recorded_by_name: 'Stationsrechner',
          note: 'Brand Wohnhaus',
          expand: { created_by: { name: 'Konto' }, kind: { name: 'Einsatz' } },
        },
        { id: 'u2', date: '2024-01-01 00:00:00.000Z', kind: 'exercise', recorded_by_name: '', expand: { created_by: { name: 'Konto' }, kind: { name: 'Übung' } } },
      ]),
      '/api/collections/checks/records': list([
        {
          id: 'c1',
          date: '2025-11-03 00:00:00.000Z',
          result: 'passed',
          leak_start_mbar: -10,
          leak_end_mbar: -9,
          opening_pressure_mbar: 5.1,
          expand: { check_type: { name: 'Maskenprüfung' }, performed_by: { name: 'R. Loisinger' } },
        },
      ]),
      '/api/collections/moves/records': list([
        {
          id: 'mv1',
          created: '2026-10-22 08:00:00.000Z',
          expand: { from_location: { name: 'RLF' }, to_location: { name: 'AS-Werkstatt' }, moved_by: { name: 'Hans' } },
        },
      ]),
      '/api/collections/care/records': list([
        { id: 'k1', date: '2026-10-23 00:00:00.000Z', step: 'waschen', step_done: 'Gewaschen', expand: { done_by: { name: 'Eva' } } },
      ]),
    })
    const history = await listHistory('i1')
    expect(history.find((h) => h.id === 'c1')?.check?.readings).toEqual({ start: -10, end: -9, opening: 5.1 })
    expect(history.map((h) => [h.date, h.title, h.detail])).toEqual([
      ['2026-10-23', 'Gewaschen', 'Eva'],
      ['2026-10-22', 'Umgelagert: RLF → AS-Werkstatt', 'Hans'],
      ['2026-10-21', 'Einsatz', 'Erfasst von Stationsrechner · Brand Wohnhaus'],
      ['2025-11-03', 'Maskenprüfung: bestanden', 'R. Loisinger · Dichtheit -10 → -9 mbar (Verlust 1), Öffnungsdruck 5,1 mbar'],
      ['2024-01-01', 'Übung', 'Erfasst von Konto'],
    ])
  })
})
