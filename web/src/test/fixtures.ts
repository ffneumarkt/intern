// Test data, the former UI sketch: Maske 01–06 and LA 01–02 in two categories.
import type { Category, CheckType, Due, HistoryEntry, Item, Location, StockGoal } from '../api/material'
import type { DueState } from '../components/DueStateBadge'

const categories: Category[] = [
  { id: 'masken', name: 'Atemschutzmasken', maxServiceLifeYears: 15, variants: ['5-Punkt', '2-Punkt'] },
  { id: 'lungenautomaten', name: 'Lungenautomaten' },
]

const locations: Location[] = [
  { id: 'werkstatt', name: 'AS-Werkstatt', isDefault: true, position: 3 },
  { id: 'last', name: 'LAST', isDefault: false, position: 1 },
  { id: 'rlf', name: 'RLF', isDefault: false, position: 2 },
]

const checkTypes: CheckType[] = [
  { id: 'maskenpruefung', categoryId: 'masken', name: 'Maskenprüfung', intervalMonths: 12, afterUse: true, isDefault: false, measurements: false, alsoSatisfies: [] },
  { id: 'fuenfjahr', categoryId: 'masken', name: '5-Jahres-Prüfung', intervalMonths: 60, afterUse: false, isDefault: false, measurements: false, alsoSatisfies: ['maskenpruefung'] },
  { id: 'la-jahr', categoryId: 'lungenautomaten', name: 'Jahresprüfung', intervalMonths: 12, afterUse: true, isDefault: false, measurements: false, alsoSatisfies: [] },
]

const checkDue = (label: string, date: string, state: DueState, checkTypeId = 'maskenpruefung'): Due => ({
  kind: 'check',
  checkTypeId,
  label,
  date,
  state,
})

const mask = (n: string, dueState: DueState, dueDate: string, extra: Partial<Item> = {}): Item => ({
  id: `m${n}`,
  categoryId: 'masken',
  name: `Maske ${n}`,
  serial: `DR-4711-${n}`,
  barcode: `M-0${n}`,
  manufacturedOn: '2016-03-01',
  status: 'active',
  dueState,
  dues: [
    checkDue('Maskenprüfung', dueDate, dueState),
    checkDue('5-Jahres-Prüfung', '2028-05-12', 'ok', 'fuenfjahr'),
    { kind: 'endOfLife', label: 'Lebensdauer', date: '2031-03-01', state: 'ok' },
  ],
  ...extra,
})

const items = (): Item[] => [
  mask('01', 'overdue', '2026-10-21', { locationId: 'werkstatt', variant: '5-Punkt' }),
  mask('02', 'dueToday', '2026-10-29', { locationId: 'last', variant: '2-Punkt' }),
  mask('03', 'dueSoon', '2026-11-08', { locationId: 'rlf', variant: '5-Punkt' }),
  mask('04', 'ok', '2027-06-14', { locationId: 'rlf', variant: '2-Punkt' }),
  mask('05', 'overdue', '2026-10-27', { status: 'defective', note: 'Ausatemventil undicht', locationId: 'werkstatt', variant: '5-Punkt' }),
  mask('06', 'ok', '-', { status: 'retired', dues: [], locationId: 'werkstatt', variant: '2-Punkt' }),
  {
    id: 'l01',
    categoryId: 'lungenautomaten',
    name: 'LA 01',
    barcode: 'L-001',
    locationId: 'rlf',
    status: 'active',
    dueState: 'dueSoon',
    dues: [checkDue('Jahresprüfung', '2026-11-05', 'dueSoon', 'la-jahr')],
  },
  { id: 'l02', categoryId: 'lungenautomaten', name: 'LA 02', locationId: 'werkstatt', status: 'active', dueState: 'ok', dues: [] },
]

const history: HistoryEntry[] = [
  {
    id: 'use1', itemId: 'm01', date: '2026-10-21', kind: 'use', title: 'Einsatz', detail: 'Erfasst von Stationsrechner · Brand Wohnhaus',
    use: { kind: 'operation', recordedByName: 'Stationsrechner', note: 'Brand Wohnhaus' },
  },
  {
    id: 'check1', itemId: 'm01', date: '2025-11-03', kind: 'check', title: 'Maskenprüfung: bestanden', detail: 'R. Loisinger',
    check: { result: 'passed', note: '' },
  },
  {
    id: 'check2', itemId: 'm01', date: '2023-05-12', kind: 'check', title: '5-Jahres-Prüfung: bestanden', detail: 'Prüfstelle',
    check: { result: 'passed', note: '' },
  },
]

// Copies, so a test that changes a check type does not change the next test's data.
export const freshData = () => ({
  useKinds: [
    { id: 'operation', name: 'Einsatz', position: 1 },
    { id: 'exercise', name: 'Übung', position: 2 },
    { id: 'other', name: 'Sonstiges', position: 3 },
  ],
  categories: categories.map((c) => ({ ...c, ...(c.variants && { variants: [...c.variants] }) })),
  locations: locations.map((l) => ({ ...l })),
  checkTypes: checkTypes.map((t) => ({ ...t })),
  items: items(),
  history: [...history],
  stockGoals: [] as StockGoal[],
})
