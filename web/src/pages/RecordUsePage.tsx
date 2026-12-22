import { List, Row, RowLabel } from '@/components/ui/list'
import { CircleX } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { listCategories, listItems, listUseKinds, recordCare, recordUse, type CareStep, type Category, type Item } from '../api/material'
import AssignCode from '../components/AssignCode'
import { Field, SelectField, TextAreaField } from '../components/Field'
import Loaded from '../components/Loaded'
import Page from '../components/Page'
import Scanner from '../components/Scanner'
import { content, format } from '../content'
import { findByBarcode, searchItems } from '../material/items'
import { paths } from '../routes'
import { useSession } from '../session'
import { futureDateMessage, isFuture, today } from '../today'
import { useBusy } from '../useBusy'
import { useResource } from '../useResource'
import { ActionBar, AppButton, BlockButton, Card, ErrorText, Hint } from '../components/ui'

// Remembered per account and device, so a second account on the same phone does not get the first one's name.
const recordedByKey = (userId: string | undefined) => `intern.recordedBy:${userId ?? ''}`

function readRecordedBy(userId: string | undefined): string | null {
  try {
    return localStorage.getItem(recordedByKey(userId)) || null
  } catch {
    return null
  }
}

function rememberRecordedBy(userId: string | undefined, name: string) {
  try {
    localStorage.setItem(recordedByKey(userId), name)
  } catch {
    // storage unavailable: the name is typed again next time
  }
}

// The action a category starts its care with, such as washing: it can be recorded together with the use.
function firstAction(categories: Category[], item: Item): CareStep | undefined {
  const step = categories.find((c) => c.id === item.categoryId)?.careSteps?.[0]
  return step?.kind === 'action' ? step : undefined
}

async function loadForm() {
  const [items, categories, useKinds] = await Promise.all([listItems(), listCategories(), listUseKinds()])
  return { items, categories, useKinds }
}

export default function RecordUsePage() {
  const { canAnywhere, user } = useSession()
  const navigate = useNavigate()
  const resource = useResource(loadForm)
  const [scanned, setScanned] = useState<Item[]>([])
  const [code, setCode] = useState('')
  const [unknown, setUnknown] = useState<string | null>(null)
  // Unset until the user moves between the steps.
  const [chosenStep, setStep] = useState<'scan' | 'form' | null>(null)
  const [date, setDate] = useState(today)
  const [chosenKind, setKind] = useState<string | null>(null)
  // What the user typed; until then the name remembered for this account, else the account's own name.
  const [typedRecordedBy, setRecordedBy] = useState<string | null>(null)
  const recordedBy = typedRecordedBy ?? readRecordedBy(user?.id) ?? user?.name ?? ''
  const [note, setNote] = useState('')
  const [scope, setScope] = useState<'withCare' | 'useOnly'>('withCare')
  // Items whose use is saved but whose care step is not: a retry must not record the use again.
  const [usedIds, setUsedIds] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const { busy, once } = useBusy()
  const preselectedId = new URLSearchParams(useLocation().search).get('geraet')
  const items = resource.data?.items
  const preselected = items?.find((i) => i.id === preselectedId)
  // Decided while rendering: a scan step shown even once would already ask for the camera.
  const step = chosenStep ?? (preselected ? 'form' : 'scan')

  const add = (item: Item) => setScanned((list) => (list.some((i) => i.id === item.id) ? list : [...list, item]))

  // Opened from an item's detail page: that item is the one to record. Added while rendering, once,
  // so the form never shows without it.
  const [seededId, setSeededId] = useState<string | null>(null)
  if (preselected && seededId !== preselected.id) {
    setSeededId(preselected.id)
    add(preselected)
  }

  const pick = (item: Item) => {
    add(item)
    setUnknown(null)
    setCode('')
  }

  // A code from the camera or the manual field: known items join the list, anything else is reported.
  const handleCode = (value: string) => {
    if (!items) return
    const item = findByBarcode(items, value)
    setUnknown(item ? null : value)
    if (item) add(item)
  }

  const submitCode = (e: FormEvent) => {
    e.preventDefault()
    const value = code.trim()
    if (!value) return
    handleCode(value)
    setCode('')
  }

  const copy = content.material.recordUse
  const common = content.site.common
  const useKinds = resource.data?.useKinds ?? []
  const kind = chosenKind ?? useKinds[0]?.id ?? ''

  // Saved items leave the list one by one, so a retry after a failure writes only the rest.
  const save = async (categories: Category[]) => {
    if (isFuture(date)) {
      setError(futureDateMessage)
      return
    }
    setError(null)
    rememberRecordedBy(user?.id, recordedBy)
    let remaining = scanned
    try {
      for (const item of scanned) {
        if (!usedIds.includes(item.id)) {
          await recordUse(item.id, { date, kind, recordedByName: recordedBy, note })
          setUsedIds((ids) => [...ids, item.id])
        }
        const step = firstAction(categories, item)
        if (step && scope === 'withCare') await recordCare(item.id, step.id, date)
        remaining = remaining.filter((i) => i.id !== item.id)
        setScanned(remaining)
      }
    } catch {
      setError(common.errors.saveFailed)
      return
    }
    navigate(paths.dueList)
  }

  return (
    <Page title={copy.title} back={paths.dueList}>
      <Loaded resource={resource}>
        {({ items, categories }) => {
          const careTexts = [...new Set(scanned.map((i) => firstAction(categories, i)?.done).filter(Boolean))]
          return step === 'scan' ? (
            <>
              <Card>
                {/* The field stays above the camera preview: on iOS, Ionic's input shim swaps in a cloned input
                    for a field low on the page, which loses focus and stops Enter from submitting. */}
                <form onSubmit={submitCode}>
                  <Field boxed clearable enterKeyHint="search" label={copy.manualCodeLabel} value={code} autoComplete="off" autoCapitalize="off" onChange={setCode} />
                </form>
                <Suggestions suggestions={searchItems(items, code, scanned.map((i) => i.id))} onPick={pick} />
                <Scanner onCode={handleCode} active={step === 'scan'} />
              </Card>
              {unknown && (
                <Card tone="warning">
                  <p>{format(copy.notFound, { code: unknown })}</p>
                  {canAnywhere('manage') && (
                    <AssignCode code={unknown} items={items} onAssigned={(item) => { add(item); setUnknown(null) }} />
                  )}
                </Card>
              )}
              <List role="list" aria-label={copy.scannedListAria}>
                {scanned.map((i) => (
                  <Row key={i.id} role="listitem">
                    <RowLabel>{i.name}</RowLabel>
                    <AppButton
                      fill="clear"
                      slot="end"
                      aria-label={format(copy.removeItemAria, { name: i.name })}
                      onClick={() => setScanned((list) => list.filter((x) => x.id !== i.id))}
                    >
                      <CircleX aria-hidden="true" />
                    </AppButton>
                  </Row>
                ))}
              </List>
              {scanned.length > 0 && <Hint>{copy.scanAnotherHint}</Hint>}
              <ActionBar>
                <BlockButton disabled={scanned.length === 0} onClick={() => setStep('form')}>
                  {common.actions.done}
                </BlockButton>
              </ActionBar>
            </>
          ) : (
            <>
              <Hint><strong>{scanned.map((i) => i.name).join(', ')}</strong></Hint>
              <BlockButton color="medium" fill="outline" onClick={() => setStep('scan')}>
                {copy.addAnother}
              </BlockButton>
              <List>
                <Field label={copy.dateLabel} type="date" max={today()} value={date} onChange={setDate} />
                <SelectField label={copy.kindLabel} value={kind} onChange={setKind}>
                  {useKinds.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name}
                    </option>
                  ))}
                </SelectField>
                {careTexts.length > 0 && (
                  <SelectField label={copy.scopeLabel} value={scope} onChange={(value) => setScope(value as typeof scope)}>
                    <option value="withCare">{format(copy.scopeWithCare, { done: careTexts.join(', ') })}</option>
                    <option value="useOnly">{copy.scopeUseOnly}</option>
                  </SelectField>
                )}
                <Field label={copy.recordedByLabel} value={recordedBy} onChange={setRecordedBy} />
                <TextAreaField label={copy.noteLabel} value={note} onChange={setNote} />
              </List>
              {error && <ErrorText>{error}</ErrorText>}
              <ActionBar>
                <BlockButton disabled={busy} onClick={() => once(() => save(categories))}>
                  {common.actions.save}
                </BlockButton>
              </ActionBar>
            </>
          )
        }}
      </Loaded>
    </Page>
  )
}

function Suggestions({ suggestions, onPick }: { suggestions: Item[]; onPick(item: Item): void }) {
  if (suggestions.length === 0) return null
  return (
    <List role="list" aria-label={content.material.recordUse.suggestionsAria} className="suggestions">
      {suggestions.map((i) => (
        <Row key={i.id} role="listitem" detail={false} onClick={() => onPick(i)}>
          <RowLabel>
            {i.name}
            <p>{i.barcode}</p>
          </RowLabel>
        </Row>
      ))}
    </List>
  )
}
