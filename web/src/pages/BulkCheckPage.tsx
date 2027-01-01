import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { List, ListHeader, Row, RowLabel } from '@/components/ui/list'
import { listCategories, listCheckTypes, listItems, listLocations, recordCheck, type Item } from '../api/material'
import { ItemStateBadge } from '../components/DueStateBadge'
import { Field, SelectField } from '../components/Field'
import Loaded from '../components/Loaded'
import Page from '../components/Page'
import SearchBar from '../components/SearchBar'
import { ActionBar, AppButton, BlockButton, ErrorText, Hint, NoAccess } from '../components/ui'
import { content, format } from '../content'
import { findByBarcode, findOne, searchItems } from '../material/items'
import { paths } from '../routes'
import { useSession } from '../session'
import { futureDateMessage, isFuture, today } from '../today'
import { useBusy } from '../useBusy'
import { useResource } from '../useResource'

const copy = content.material.bulkCheck
const common = content.site.common

const load = async () => {
  const [categories, items, checkTypes, locations] = await Promise.all([listCategories(), listItems(), listCheckTypes(), listLocations()])
  return { categories, items, checkTypes, locations }
}

// Records a passed check for many items at once: an outside company checks them together. The items stay where they
// are. One that failed is left out and recorded on its own, so it stays due until then.
export default function BulkCheckPage() {
  const { categoryId = '' } = useParams()
  const navigate = useNavigate()
  const { can, levelsLoaded } = useSession()
  const resource = useResource(load)
  const [selectedType, setSelectedType] = useState('')
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const [text, setText] = useState('')
  const [unknown, setUnknown] = useState<string | null>(null)
  const [ticked, setTicked] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const { busy, once } = useBusy()

  const tick = (ids: string[], on: boolean) =>
    setTicked((current) => (on ? [...new Set([...current, ...ids])] : current.filter((id) => !ids.includes(id))))

  // Saved items are unticked one by one, so a retry after a failure writes only the rest.
  const save = async (ids: string[], checkTypeId: string) => {
    if (isFuture(date)) {
      setError(futureDateMessage)
      return
    }
    setError(null)
    try {
      for (const id of ids) {
        await recordCheck(id, { checkTypeId, date, result: 'passed', note })
        tick([id], false)
      }
    } catch {
      setError(common.errors.saveFailed)
      return
    }
    navigate(paths.category(categoryId))
  }

  return (
    <Page title={copy.title} back={paths.category(categoryId)}>
      <Loaded resource={resource}>
        {({ categories, items: allItems, checkTypes, locations }) => {
          const types = checkTypes.filter((t) => t.categoryId === categoryId && t.procedure === 'bulk')
          if (!levelsLoaded) return null
          if (!can(categoryId, 'check') || types.length === 0) return <NoAccess />
          const checkTypeId = selectedType || types[0].id
          const items = allItems.filter((i) => i.categoryId === categoryId && i.status !== 'retired')
          const shown = text.trim() ? searchItems(items, text, []) : items
          const groups = [...locations, { id: undefined, name: copy.noLocation }]
            .map((l) => ({ name: l.name, items: shown.filter((i) => (locations.some((known) => known.id === i.locationId) ? i.locationId : undefined) === l.id) }))
            .filter((g) => g.items.length > 0)
          const chosen = items.filter((i) => ticked.includes(i.id)).map((i) => i.id)

          const scanned = (code: string) => {
            const item = findByBarcode(items, code)
            setUnknown(item ? null : code)
            if (item) tick([item.id], true)
          }
          const submit = () => {
            const item = findOne(items, text)
            if (!item) return
            tick([item.id], true)
            setText('')
          }

          return (
            <>
              <Hint>
                <strong>{categories.find((c) => c.id === categoryId)?.name}</strong>
                {types.length === 1 && ` · ${types[0].name}`}
              </Hint>
              <List>
                {types.length > 1 && (
                  <SelectField label={copy.checkTypeLabel} value={checkTypeId} onChange={setSelectedType}>
                    {types.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </SelectField>
                )}
                <Field label={copy.dateLabel} type="date" max={today()} value={date} onChange={setDate} />
                <Field label={copy.noteLabel} value={note} onChange={setNote} />
              </List>
              <Hint>{copy.hint}</Hint>
              <SearchBar text={text} onText={setText} onSubmit={submit} onCode={scanned} keepScanning />
              {unknown && <ErrorText role="status">{format(content.material.search.notFound, { text: unknown })}</ErrorText>}
              {groups.length === 0 && <p className="ui-empty">{text.trim() ? format(content.material.search.notFound, { text: text.trim() }) : copy.empty}</p>}
              {groups.map((group) => (
                <Group key={group.name} name={group.name} items={group.items} ticked={ticked} onTick={tick} />
              ))}
              {error && <ErrorText role="alert">{error}</ErrorText>}
              <ActionBar>
                <BlockButton color="check" disabled={busy || chosen.length === 0} onClick={() => once(() => save(chosen, checkTypeId))}>
                  {chosen.length === 0 ? copy.saveNone : chosen.length === 1 ? copy.saveOne : format(copy.saveMany, { count: chosen.length })}
                </BlockButton>
              </ActionBar>
            </>
          )
        }}
      </Loaded>
    </Page>
  )
}

// The items of one location, to tick one by one or all at once.
function Group({ name, items, ticked, onTick }: { name: string; items: Item[]; ticked: string[]; onTick(ids: string[], on: boolean): void }) {
  const count = items.filter((i) => ticked.includes(i.id)).length
  const all = count === items.length
  return (
    <section aria-label={name}>
      <List>
        <ListHeader className="flex items-center justify-between gap-3 pr-0">
          <span>{format(copy.groupHeader, { name, count, total: items.length })}</span>
          <AppButton
            fill="clear"
            size="small"
            className="normal-case"
            aria-label={format(all ? copy.untickAllAria : copy.tickAllAria, { name })}
            onClick={() => onTick(items.map((i) => i.id), !all)}
          >
            {all ? copy.untickAll : copy.tickAll}
          </AppButton>
        </ListHeader>
        {items.map((i) => (
          <Row key={i.id}>
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 self-stretch">
              <input
                type="checkbox"
                className="m-0 size-[22px] shrink-0 accent-check"
                aria-label={i.name}
                checked={ticked.includes(i.id)}
                onChange={(e) => onTick([i.id], e.target.checked)}
              />
              <RowLabel>
                {i.name}
                {i.barcode && <p>{i.barcode}</p>}
              </RowLabel>
            </label>
            <ItemStateBadge item={i} />
          </Row>
        ))}
      </List>
    </section>
  )
}
