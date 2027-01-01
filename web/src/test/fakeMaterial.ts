// In-memory stand-in for api/material. Tests read and change `data`; setup.ts resets it.
import { BarcodeTakenError, CheckTypeInUseError, ItemHasHistoryError, ItemPartlySavedError, InUseError, NameTakenError } from '../api/errors'
import type { CheckInput, CheckTypeInput, ItemInput, StockGoalInput, UseInput } from '../api/material'
import { place } from '../material/locations'
import { checkReadings, measurementDetail } from '../material/measurements'
import { regulatorDetail } from '../material/regulator'
import { freshData } from './fixtures'

export type * from '../api/material'

export let data = freshData()
export const failing = {
  reads: false,
  check: false,
  checkFor: new Set<string>(),
  useFor: new Set<string>(),
  barcode: false,
  initialChecks: false,
  deleteCheckType: false,
  deleteItem: false,
  locationInUse: false,
  locationName: false,
  locationOrder: false,
  move: false,
  care: false,
}
export const calls = {
  createdLocations: [] as string[],
  updatedLocations: [] as { id: string; name: string }[],
  deletedLocations: [] as string[],
  locationOrders: [] as string[][],
  useKindOrders: [] as string[][],
  uses: [] as { itemId: string; input: UseInput }[],
  checks: [] as { itemId: string; input: CheckInput }[],
  retired: [] as string[],
  createdItems: [] as { input: ItemInput; lastChecked: Record<string, string> }[],
  updatedItems: [] as { itemId: string; input: Omit<ItemInput, 'categoryId'> }[],
  deletedItems: [] as string[],
  assigned: [] as { itemId: string; barcode: string }[],
  createdCheckTypes: [] as CheckTypeInput[],
  updatedCheckTypes: [] as { id: string; input: Omit<CheckTypeInput, 'categoryId'> }[],
  savedStockGoals: [] as { categoryId: string; goals: StockGoalInput[] }[],
  moves: [] as { itemId: string; toLocationId: string }[],
  care: [] as { itemId: string; stepId: string; date?: string }[],
}

export function resetMaterial() {
  data = freshData()
  failing.reads = false
  failing.check = false
  failing.barcode = false
  failing.initialChecks = false
  failing.deleteCheckType = false
  failing.deleteItem = false
  failing.locationInUse = false
  failing.locationName = false
  failing.move = false
  failing.care = false
  calls.care = []
  calls.moves = []
  calls.createdItems = []
  calls.updatedItems = []
  calls.deletedItems = []
  calls.createdLocations = []
  calls.updatedLocations = []
  calls.deletedLocations = []
  calls.locationOrders = []
  calls.useKindOrders = []
  failing.locationOrder = false
  calls.assigned = []
  calls.createdCheckTypes = []
  calls.updatedCheckTypes = []
  calls.savedStockGoals = []
  failing.useFor.clear()
  failing.checkFor.clear()
  calls.uses = []
  calls.checks = []
  calls.retired = []
}

async function read<T>(value: () => T): Promise<T> {
  if (failing.reads) throw new TypeError('Failed to fetch')
  return value()
}

export const listCategories = () => read(() => data.categories)
export const listLocations = () => read(() => data.locations)
export const listStockGoals = () => read(() => data.stockGoals)

export async function saveStockGoals(categoryId: string, goals: StockGoalInput[]) {
  calls.savedStockGoals.push({ categoryId, goals })
  data.stockGoals = [
    ...data.stockGoals.filter((g) => g.categoryId !== categoryId),
    ...goals
      .filter((g) => g.target > 0)
      .map((g) => ({
        id: `goal-${categoryId}-${g.locationId}-${g.variant}`,
        categoryId,
        ...g,
      })),
  ]
}

export async function createLocation(name: string) {
  if (failing.locationName) throw new NameTakenError()
  calls.createdLocations.push(name)
  data.locations.push({ id: `neu-${name}`, name, isDefault: false, position: data.locations.length + 1 })
}

export async function updateLocation(id: string, name: string) {
  if (failing.locationName) throw new NameTakenError()
  calls.updatedLocations.push({ id, name })
  data.locations = data.locations.map((l) => (l.id === id ? { ...l, name } : l))
}

export async function saveLocationOrder(ids: string[]) {
  if (failing.locationOrder) throw new TypeError('Failed to fetch')
  calls.locationOrders.push(ids)
  data.locations = data.locations.map((l) => ({ ...l, position: ids.indexOf(l.id) + 1 }))
}

export const listUseKinds = () => read(() => [...data.useKinds].sort((a, b) => a.position - b.position))

export async function saveUseKindOrder(ids: string[]) {
  calls.useKindOrders.push(ids)
  data.useKinds = data.useKinds.map((k) => ({ ...k, position: ids.indexOf(k.id) + 1 }))
}

export async function createUseKind(name: string) {
  data.useKinds = [...data.useKinds, { id: `neu-${name}`, name, position: data.useKinds.length + 1 }]
}

export async function updateUseKind(id: string, name: string) {
  data.useKinds = data.useKinds.map((k) => (k.id === id ? { ...k, name } : k))
}

export async function deleteUseKind(id: string) {
  data.useKinds = data.useKinds.filter((k) => k.id !== id)
}

export async function deleteLocation(id: string) {
  if (failing.locationInUse) throw new InUseError()
  calls.deletedLocations.push(id)
  data.locations = data.locations.filter((l) => l.id !== id)
}

export const listCheckTypes = () => read(() => data.checkTypes)
export const listItems = () => read(() => data.items)
export const listHistory = (itemId: string) => read(() => data.history.filter((h) => h.itemId === itemId))

export async function recordUse(itemId: string, input: UseInput) {
  if (failing.useFor.has(itemId)) throw new TypeError('Failed to fetch')
  calls.uses.push({ itemId, input })
  // Like the server: a used item is in the default location.
  const home = data.locations.find((l) => l.isDefault)
  data.items = data.items.map((i) => (i.id === itemId ? { ...i, locationId: home?.id } : i))
}

const resultLabels = { passed: 'bestanden', defect: 'Mangel', retired: 'ausgeschieden' }

export async function recordCheck(itemId: string, input: CheckInput) {
  if (failing.check || failing.checkFor.has(itemId)) throw new TypeError('Failed to fetch')
  calls.checks.push({ itemId, input })
  const type = data.checkTypes.find((t) => t.id === input.checkTypeId)
  // Like the server: a check with a location moves the item there, without one it notes where the item is.
  if (input.locationId) data.items = data.items.map((i) => (i.id === itemId ? { ...i, locationId: input.locationId } : i))
  const where = data.locations.find((l) => l.id === (input.locationId ?? data.items.find((i) => i.id === itemId)?.locationId))
  data.history.unshift({
    id: `check${data.history.length + 100}`,
    check: {
      result: input.result,
      note: input.note ?? '',
      readings: checkReadings(input.leakStartMbar, input.leakEndMbar, input.openingPressureMbar),
      regulator: input.readings,
    },
    itemId,
    date: input.date,
    kind: 'check',
    title: `${type?.name}: ${resultLabels[input.result]}`,
    detail: [place(where?.name), measurementDetail(input.leakStartMbar, input.leakEndMbar, input.openingPressureMbar), regulatorDetail(input.readings), input.note].filter(Boolean).join(' · '),
  })
}

export async function moveItem(itemId: string, toLocationId: string) {
  if (failing.move) throw new TypeError('Failed to fetch')
  calls.moves.push({ itemId, toLocationId })
  const from = data.locations.find((l) => l.id === data.items.find((i) => i.id === itemId)?.locationId)
  const to = data.locations.find((l) => l.id === toLocationId)
  data.items = data.items.map((i) => (i.id === itemId ? { ...i, locationId: toLocationId } : i))
  data.history.unshift({
    id: `move${data.history.length + 100}`,
    itemId,
    date: '2026-10-29',
    kind: 'move',
    title: `Umgelagert: ${from?.name ?? '–'} → ${to?.name}`,
    detail: '',
  })
}

export async function recordCare(itemId: string, stepId: string, date?: string) {
  if (failing.care) throw new TypeError('Failed to fetch')
  calls.care.push({ itemId, stepId, date })
  const item = data.items.find((i) => i.id === itemId)
  const step = data.categories.find((c) => c.id === item?.categoryId)?.careSteps?.find((s) => s.id === stepId)
  data.history.unshift({ id: `care${data.history.length + 100}`, itemId, date: date ?? '2026-10-29', kind: 'care', title: step?.done ?? '', detail: '' })
}

export async function retireItem(itemId: string) {
  calls.retired.push(itemId)
}

export async function createItem(input: ItemInput, lastChecked: Record<string, string>) {
  if (failing.barcode) throw new BarcodeTakenError()
  calls.createdItems.push({ input, lastChecked })
  data.items.push({ ...input, id: 'neu', status: 'active', dueState: 'ok', dues: [] })
  if (failing.initialChecks) throw new ItemPartlySavedError()
  return 'neu'
}

export async function updateItem(itemId: string, input: Omit<ItemInput, 'categoryId'>) {
  if (failing.barcode) throw new BarcodeTakenError()
  calls.updatedItems.push({ itemId, input })
}

export async function assignBarcode(itemId: string, barcode: string) {
  if (failing.barcode) throw new BarcodeTakenError()
  calls.assigned.push({ itemId, barcode })
  const item = data.items.find((i) => i.id === itemId)
  if (item) item.barcode = barcode
}

export async function deleteItem(itemId: string) {
  if (failing.deleteItem) throw new ItemHasHistoryError()
  calls.deletedItems.push(itemId)
  data.items = data.items.filter((i) => i.id !== itemId)
}

export async function createCheckType(input: CheckTypeInput) {
  calls.createdCheckTypes.push(input)
}

export async function updateCheckType(id: string, input: Omit<CheckTypeInput, 'categoryId'>) {
  calls.updatedCheckTypes.push({ id, input })
}

export async function deleteCheckType(id: string) {
  if (failing.deleteCheckType) throw new CheckTypeInUseError()
  data.checkTypes = data.checkTypes.filter((t) => t.id !== id)
}
