import { ClientResponseError } from 'pocketbase'
import { content, format } from '../content'
import type { DueState } from '../components/DueStateBadge'
import { pb } from './client'
import { today } from '../today'
import { place } from '../material/locations'
import { checkReadings, measurementDetail, type CheckReadings } from '../material/measurements'
import { regulatorDetail, regulatorReadings, type RegulatorReadings } from '../material/regulator'
import { BarcodeTakenError, CheckTypeInUseError, ItemHasHistoryError, ItemPartlySavedError, InUseError, NameTakenError } from './errors'

export interface Category {
  id: string
  name: string
  maxServiceLifeYears?: number
  // How many days ahead a due date counts as bald fällig; the server takes 14 when it is unset.
  dueSoonDays?: number
  // Optional variants an item in this category can take (e.g. mask mount types "5-Punkt", "2-Punkt").
  variants?: string[]
  // What an item goes through after a use, in order, before its after-use check.
  careSteps?: CareStep[]
}

export interface CareStep {
  id: string
  kind: 'action' | 'wait'
  // The state while the step is open, e.g. "Zu waschen".
  label: string
  // An action's button and history text, e.g. "Gewaschen".
  done?: string
  // A wait's length.
  days?: number
}

// The care step an item waits on; `until` is the day a wait ends.
export interface OpenCare {
  id: string
  label: string
  done?: string
  until?: string
}

// How a check is done: 'mask' and 'regulator' ask for the readings of the mask or Lungenautomat test, 'bulk' is done by an outside company for many
// items at once and can be recorded together (BulkCheckPage); '' is a plain check.
export type CheckProcedure = '' | 'mask' | 'regulator' | 'bulk'

export interface CheckType {
  id: string
  categoryId: string
  name: string
  intervalMonths?: number
  afterUse: boolean
  isDefault: boolean
  procedure: CheckProcedure
  alsoSatisfies: string[]
}

// Where an item can be: the workshop (the default) and the trucks.
export interface Location {
  id: string
  name: string
  isDefault: boolean
  // Where it is shown on Bestand and Start, from 1.
  position: number
}

// Per-location target count for a category and optional variant (e.g. RLF: 7x 5-Punkt).
export interface StockGoal {
  id: string
  categoryId: string
  locationId: string
  variant: string
  target: number
}

// `care` is the end of a wait after a use; the web app adds it for the Zeitplan, the server does not send it.
export type DueKind = 'check' | 'endOfLife' | 'defect' | 'care'

export interface Due {
  kind: DueKind
  checkTypeId?: string
  label: string
  date: string
  state: DueState
}

export interface Item {
  id: string
  categoryId: string
  name: string
  variant?: string
  serial?: string
  barcode?: string
  manufacturedOn?: string
  status: 'active' | 'defective' | 'retired'
  note?: string
  // Where the item is now.
  locationId?: string
  dueState: DueState
  dues: Due[]
  care?: OpenCare
}

export interface UseKind {
  id: string
  name: string
  position: number
}

export interface HistoryEntry {
  // The id of the use or check, for a correction.
  id: string
  itemId: string
  date: string
  kind: 'use' | 'check' | 'move' | 'care'
  title: string
  detail: string
  // What a correction can change.
  use?: { kind: string; recordedByName: string; note: string }
  check?: { result: CheckInput['result']; note: string; readings?: CheckReadings; regulator?: RegulatorReadings }
}

interface DueResponse {
  items: (Omit<Item, 'dueState' | 'dues'> & { state: DueState; dues: Omit<Due, 'label'>[] })[]
}

const resultLabels: Record<string, string> = content.material.checkResults.history

const calendarDate = (value: string) => value.slice(0, 10)

const joined = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ')

export async function listCategories(): Promise<Category[]> {
  const records = await pb.collection('categories').getFullList({ sort: 'name' })
  return records.map((r) => {
    const variants = Array.isArray(r.variants)
      ? r.variants.filter((v): v is string => typeof v === 'string' && v.trim() !== '')
      : []
    const careSteps = Array.isArray(r.care_steps) ? (r.care_steps as CareStep[]) : []
    return {
      id: r.id,
      name: r.name,
      maxServiceLifeYears: r.max_service_life_years || undefined,
      dueSoonDays: r.due_soon_days || undefined,
      ...(variants.length > 0 && { variants }),
      ...(careSteps.length > 0 && { careSteps }),
    }
  })
}

export async function listStockGoals(): Promise<StockGoal[]> {
  const records = await pb.collection('stock_goals').getFullList()
  return records.map((r) => ({
    id: r.id,
    categoryId: r.category,
    locationId: r.location,
    variant: r.variant ?? '',
    target: Number(r.target) || 0,
  }))
}

export interface StockGoalInput {
  locationId: string
  variant: string
  target: number
}

// Replaces all stock goals of a category atomically in one server transaction.
export async function saveStockGoals(categoryId: string, goals: StockGoalInput[]): Promise<void> {
  await pb.send(`/api/material/categories/${categoryId}/goals`, { method: 'PUT', body: { goals } })
}

// For selection lists: the default location first, then the others by position.
export async function listLocations(): Promise<Location[]> {
  const records = await pb.collection('locations').getFullList({ sort: 'position' })
  return records
    .map((r) => ({ id: r.id, name: r.name, isDefault: !!r.is_default, position: r.position }))
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.position - b.position)
}

// Saves the order of all locations at once.
export async function saveLocationOrder(ids: string[]): Promise<void> {
  await pb.send('/api/material/locations/order', { method: 'PUT', body: { ids } })
}

const explainName = (err: unknown): unknown =>
  err instanceof ClientResponseError && err.response?.data?.name ? new NameTakenError() : err

export async function createLocation(name: string): Promise<void> {
  try {
    await pb.collection('locations').create({ name })
  } catch (err) {
    throw explainName(err)
  }
}

export async function updateLocation(id: string, name: string): Promise<void> {
  try {
    await pb.collection('locations').update(id, { name })
  } catch (err) {
    throw explainName(err)
  }
}

export async function deleteLocation(id: string): Promise<void> {
  try {
    await pb.collection('locations').delete(id)
  } catch (err) {
    throw err instanceof ClientResponseError && err.status === 400 ? new InUseError() : err
  }
}

// What a use was for (Einsatz, Übung, …), in the order they are offered; the first one is preselected.
export async function listUseKinds(): Promise<UseKind[]> {
  const records = await pb.collection('use_kinds').getFullList({ sort: 'position' })
  return records.map((r) => ({ id: r.id, name: r.name, position: r.position }))
}

export async function saveUseKindOrder(ids: string[]): Promise<void> {
  await pb.send('/api/material/use-kinds/order', { method: 'PUT', body: { ids } })
}

export async function createUseKind(name: string): Promise<void> {
  try {
    await pb.collection('use_kinds').create({ name })
  } catch (err) {
    throw explainName(err)
  }
}

export async function updateUseKind(id: string, name: string): Promise<void> {
  try {
    await pb.collection('use_kinds').update(id, { name })
  } catch (err) {
    throw explainName(err)
  }
}

export async function deleteUseKind(id: string): Promise<void> {
  try {
    await pb.collection('use_kinds').delete(id)
  } catch (err) {
    throw err instanceof ClientResponseError && err.status === 400 ? new InUseError() : err
  }
}

export async function listCheckTypes(): Promise<CheckType[]> {
  const records = await pb.collection('check_types').getFullList({ sort: 'name' })
  return records.map((r) => ({
    id: r.id,
    categoryId: r.category,
    name: r.name,
    intervalMonths: r.interval_months || undefined,
    afterUse: r.after_use,
    isDefault: r.is_default,
    procedure: r.procedure ?? '',
    alsoSatisfies: r.also_satisfies ?? [],
  }))
}

// The only source of item lists: the server computes due dates, so the logic exists once.
export async function listItems(): Promise<Item[]> {
  const [{ items }, checkTypes] = await Promise.all([
    pb.send<DueResponse>('/api/material/due', {}),
    listCheckTypes(),
  ])
  const dueLabel = (due: Omit<Due, 'label'>) => {
    if (due.kind === 'endOfLife') return content.material.dueKinds.endOfLife
    if (due.kind === 'defect') return content.material.dueKinds.defect
    return checkTypes.find((t) => t.id === due.checkTypeId)?.name ?? content.material.dueKinds.checkFallback
  }
  return items.map(({ state, dues, ...item }) => ({
    ...item,
    dueState: state,
    dues: dues.map((due) => ({ ...due, label: dueLabel(due) })),
  }))
}

export async function listHistory(itemId: string): Promise<HistoryEntry[]> {
  const filter = pb.filter('item = {:itemId}', { itemId })
  const [uses, checks, moves, care] = await Promise.all([
    pb.collection('uses').getFullList({ filter, expand: 'created_by,location,kind' }),
    pb.collection('checks').getFullList({ filter, expand: 'check_type,performed_by,location' }),
    pb.collection('moves').getFullList({ filter, expand: 'moved_by,from_location,to_location' }),
    pb.collection('care').getFullList({ filter, expand: 'done_by' }),
  ])
  const entries: (HistoryEntry & { created: string })[] = [
    ...uses.map((u) => ({
      id: u.id,
      use: { kind: u.kind, recordedByName: u.recorded_by_name ?? '', note: u.note ?? '' },
      itemId,
      created: u.created,
      date: calendarDate(u.date),
      kind: 'use' as const,
      title: u.expand?.kind?.name ?? '',
      detail: joined(
        format(content.material.history.recordedBy, { name: u.recorded_by_name || u.expand?.created_by?.name || '' }),
        place(u.expand?.location?.name),
        u.note,
      ),
    })),
    ...checks.map((c) => ({
      id: c.id,
      check: {
        result: c.result as CheckInput['result'],
        note: c.note ?? '',
        readings: checkReadings(c.leak_start_mbar, c.leak_end_mbar, c.opening_pressure_mbar),
        regulator: regulatorReadings(c.readings),
      },
      itemId,
      created: c.created,
      date: calendarDate(c.date),
      kind: 'check' as const,
      title: `${c.expand?.check_type?.name}: ${resultLabels[c.result]}`,
      detail: joined(
        c.expand?.performed_by?.name,
        place(c.expand?.location?.name),
        measurementDetail(c.leak_start_mbar, c.leak_end_mbar, c.opening_pressure_mbar) ?? undefined,
        regulatorDetail(regulatorReadings(c.readings)),
        c.note,
      ),
    })),
    ...moves.map((mv) => ({
      id: mv.id,
      itemId,
      created: mv.created,
      date: calendarDate(mv.created),
      kind: 'move' as const,
      title: format(content.material.history.moved, {
        from: mv.expand?.from_location?.name ?? content.site.common.status.emptyDash,
        to: mv.expand?.to_location?.name ?? '',
      }),
      detail: mv.expand?.moved_by?.name ?? '',
    })),
    ...care.map((c) => ({
      id: c.id,
      itemId,
      created: c.created,
      date: calendarDate(c.date),
      kind: 'care' as const,
      title: c.step_done,
      detail: c.expand?.done_by?.name ?? '',
    })),
  ]
  return entries.sort((a, b) => b.date.localeCompare(a.date) || (b.created ?? '').localeCompare(a.created ?? ''))
}

export interface UseInput {
  date: string
  // The id of a use kind.
  kind: string
  recordedByName: string
  note: string
}

export interface CheckInput {
  checkTypeId: string
  date: string
  result: 'passed' | 'defect' | 'retired'
  note: string
  // The readings of the mask test, in mbar.
  leakStartMbar?: number
  leakEndMbar?: number
  openingPressureMbar?: number
  // Those of the Lungenautomat test.
  readings?: RegulatorReadings
  // Where the item is after the check; the server keeps the current one when it is missing.
  locationId?: string
}

export async function recordUse(itemId: string, input: UseInput): Promise<void> {
  await pb.collection('uses').create({
    item: itemId,
    date: input.date,
    kind: input.kind,
    recorded_by_name: input.recordedByName,
    note: input.note,
    created_by: pb.authStore.record?.id,
  })
}

export async function recordCheck(itemId: string, input: CheckInput): Promise<void> {
  await pb.collection('checks').create({
    item: itemId,
    check_type: input.checkTypeId,
    date: input.date,
    result: input.result,
    note: input.note,
    performed_by: pb.authStore.record?.id,
    ...(input.leakStartMbar !== undefined && { leak_start_mbar: input.leakStartMbar }),
    ...(input.leakEndMbar !== undefined && { leak_end_mbar: input.leakEndMbar }),
    ...(input.openingPressureMbar !== undefined && { opening_pressure_mbar: input.openingPressureMbar }),
    ...(input.readings && { readings: input.readings }),
    ...(input.locationId && { location: input.locationId }),
  })
}

// Moves an item to another location; the server notes where it was and refuses a retired item.
export async function moveItem(itemId: string, toLocationId: string): Promise<void> {
  await pb.collection('moves').create({ item: itemId, to_location: toLocationId, moved_by: pb.authStore.record?.id })
}

// Records an action step of the item's care as done on a day, in the user's own name.
export async function recordCare(itemId: string, stepId: string, date: string = today()): Promise<void> {
  await pb.collection('care').create({ item: itemId, step: stepId, date, done_by: pb.authStore.record?.id })
}

export async function retireItem(itemId: string): Promise<void> {
  await pb.collection('items').update(itemId, { status: 'retired' })
}

export interface ItemInput {
  categoryId: string
  name: string
  variant?: string
  serial: string
  barcode: string
  manufacturedOn: string
  note: string
  locationId: string
}

export interface CheckTypeInput {
  categoryId: string
  name: string
  intervalMonths: number
  afterUse: boolean
  isDefault: boolean
  procedure: CheckProcedure
  alsoSatisfies: string[]
}

const itemFields = (input: Omit<ItemInput, 'categoryId'>) => ({
  name: input.name,
  variant: input.variant ?? '',
  serial: input.serial,
  barcode: input.barcode,
  manufactured_on: input.manufacturedOn,
  note: input.note,
  location: input.locationId,
})

const checkTypeFields = (input: Omit<CheckTypeInput, 'categoryId'>) => ({
  name: input.name,
  interval_months: input.intervalMonths,
  after_use: input.afterUse,
  is_default: input.isDefault,
  procedure: input.procedure,
  also_satisfies: input.alsoSatisfies,
})

function explainItemError(err: unknown): unknown {
  return err instanceof ClientResponseError && err.response?.data?.barcode ? new BarcodeTakenError() : err
}

// lastChecked maps check type ids to dates; each creates an initial passed check, so existing
// equipment does not start out overdue.
export async function createItem(input: ItemInput, lastChecked: Record<string, string>): Promise<string> {
  let id: string
  try {
    const record = await pb.collection('items').create({ ...itemFields(input), category: input.categoryId, status: 'active' })
    id = record.id
  } catch (err) {
    throw explainItemError(err)
  }
  try {
    for (const [checkTypeId, date] of Object.entries(lastChecked)) {
      await recordCheck(id, { checkTypeId, date, result: 'passed', note: '' })
    }
  } catch {
    throw new ItemPartlySavedError()
  }
  return id
}

export async function updateItem(itemId: string, input: Omit<ItemInput, 'categoryId'>): Promise<void> {
  try {
    await pb.collection('items').update(itemId, itemFields(input))
  } catch (err) {
    throw explainItemError(err)
  }
}

// Saves a scanned manufacturer code on an item; a code another item has throws BarcodeTakenError.
export async function assignBarcode(itemId: string, barcode: string): Promise<void> {
  try {
    await pb.collection('items').update(itemId, { barcode })
  } catch (err) {
    throw explainItemError(err)
  }
}

// The server refuses this once an item has uses or checks.
export async function deleteItem(itemId: string): Promise<void> {
  try {
    await pb.collection('items').delete(itemId)
  } catch (err) {
    throw err instanceof ClientResponseError && err.status === 400 ? new ItemHasHistoryError() : err
  }
}

export async function createCheckType(input: CheckTypeInput): Promise<void> {
  await pb.collection('check_types').create({ ...checkTypeFields(input), category: input.categoryId })
}

export async function updateCheckType(id: string, input: Omit<CheckTypeInput, 'categoryId'>): Promise<void> {
  await pb.collection('check_types').update(id, checkTypeFields(input))
}

export async function deleteCheckType(id: string): Promise<void> {
  try {
    await pb.collection('check_types').delete(id)
  } catch (err) {
    throw err instanceof ClientResponseError && err.status === 400 ? new CheckTypeInUseError() : err
  }
}
