import { List, ListHeader, Row, RowLabel } from '@/components/ui/list'
import { CircleCheck, ScanBarcode } from 'lucide-react'
import { Chip } from '@/components/ui/chip'
import { Segment, SegmentButton } from '@/components/ui/segment'
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { listCategories, listItems, listLocations, type Due, type Item } from '../api/material'
import DueStateBadge, { type DueState } from '../components/DueStateBadge'
import ItemRow from '../components/ItemRow'
import Loaded from '../components/Loaded'
import { maxLeadDays } from '../components/notificationText'
import { locationName } from '../material/locations'
import { groupTimeline, monthsToReveal, type Entry } from '../material/timeline'
import Page from '../components/Page'
import { paths } from '../routes'
import { addDays, today } from '../today'
import { useResource } from '../useResource'
import { BlockButton, Card } from '../components/ui'

// The urgency groups of the due list, most urgent first.
const urgencyGroups: { state: DueState; label: string }[] = [
  { state: 'overdue', label: 'Überfällig' },
  { state: 'dueToday', label: 'Heute fällig' },
  { state: 'dueSoon', label: 'Bald fällig' },
]

// How many months the timeline shows at first, and how many each press of „Mehr anzeigen“ adds.
const timelineMonths = 12

// What a due date belongs to: its check type, or the end of life.
const dueKeyOf = (d: Due) => d.checkTypeId ?? d.kind

// One chip per kind of due date among the active items, check types by name.
function dueKinds(items: Item[]): { key: string; label: string }[] {
  const kinds = new Map<string, string>()
  for (const item of items) {
    if (item.status === 'retired') continue
    for (const d of item.dues) kinds.set(dueKeyOf(d), d.label)
  }
  return [...kinds].map(([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label, 'de'))
}

const load = async () => {
  const [categories, items, locations] = await Promise.all([listCategories(), listItems(), listLocations()])
  return { categories, items, locations }
}

export default function DueListPage() {
  const [category, setCategory] = useState<string | null>(null)
  const [view, setView] = useState<'due' | 'timeline'>('due')
  const [months, setMonths] = useState(timelineMonths)
  // The timeline's filter: a check type id, 'endOfLife', or null for everything.
  const [dueKey, setDueKey] = useState<string | null>(null)
  const resource = useResource(load)
  const navigate = useNavigate()
  // The filter lives in the URL, so a notification tap on the open list changes it too.
  const param = new URLSearchParams(useLocation().search).get('geraete')
  const only = param ? new Set(param.split(',').filter(Boolean)) : null
  const timeline = !only && view === 'timeline'

  return (
    <Page
      title={timeline ? 'Zeitplan' : 'Fällig'}
      onRefresh={resource.reload}
      titleAction={
        !only && (resource.data?.categories.length ?? 0) > 0 ? (
          <Link to={paths.recordUse} className="scan-action" title="Verwendung erfassen" aria-label="Verwendung erfassen">
            <ScanBarcode aria-hidden="true" />
            <span aria-hidden="true">Scannen</span>
          </Link>
        ) : undefined
      }
    >
      <Loaded resource={resource}>
        {({ categories, items, locations }) => {
          if (categories.length === 0) return <p className="ui-empty">Noch keine Kategorie freigegeben.</p>
          const visible = items.filter((i) => i.status !== 'retired' && (!category || i.categoryId === category) && (!only || only.has(i.id)))
          const groups = urgencyGroups
            .map((g) => ({ ...g, items: visible.filter((i) => i.dueState === g.state) }))
            .filter((g) => g.items.length > 0)
          const dueCount = groups.reduce((n, g) => n + g.items.length, 0)
          const categoryName = (id: string) => categories.find((c) => c.id === id)?.name
          // A reminder can come weeks before an item is "bald fällig". Such items show up only when the list
          // is filtered by a notification; later due dates, such as after a check, count as done.
          const horizon = addDays(today(), maxLeadDays)
          const upcoming = only ? visible.filter((i) => i.dueState === 'ok' && (i.dues[0]?.date ?? '9999') <= horizon) : []

          return (
            <>
              {!only && (
                <Segment value={view}>
                  <SegmentButton value="due" onClick={() => setView('due')}>
                    Fällig
                  </SegmentButton>
                  <SegmentButton value="timeline" onClick={() => setView('timeline')}>
                    Zeitplan
                  </SegmentButton>
                </Segment>
              )}
              {!timeline && (
                <div className="ui-chips">
                  <Chip outline={category !== null} onClick={() => setCategory(null)}>
                    Alle
                  </Chip>
                  {categories.map((c) => (
                    <Chip key={c.id} outline={category !== c.id} onClick={() => setCategory(c.id)}>
                      {c.name}
                    </Chip>
                  ))}
                </div>
              )}
              {only && (
                <div className="ui-chips">
                  <Chip onClick={() => navigate(paths.dueList, { replace: true })}>Alle anzeigen</Chip>
                </div>
              )}
              {only && upcoming.length === 0 && dueCount === 0 && (
                <p className="ui-empty">Alles aus dieser Benachrichtigung ist erledigt.</p>
              )}
              {timeline && (
                <>
                  <div className="ui-chips" role="group" aria-label="Art der Fälligkeit">
                    <Chip outline={dueKey !== null} onClick={() => setDueKey(null)}>
                      Alle
                    </Chip>
                    {dueKinds(items).map(({ key, label }) => (
                      <Chip key={key} outline={dueKey !== key} onClick={() => setDueKey(key)}>
                        {label}
                      </Chip>
                    ))}
                  </div>
                  <Timeline
                    items={dueKey ? items.map((i) => ({ ...i, dues: i.dues.filter((d) => dueKeyOf(d) === dueKey) })) : items}
                    months={months}
                    onMore={(shown) => setMonths((m) => monthsToReveal(shown, today(), m, timelineMonths))}
                  />
                </>
              )}
              {!only && view === 'due' && dueCount === 0 && (
                <Card>
                  <div className="due-all-ok">
                    <CircleCheck aria-hidden="true" />
                    <div>
                      <strong>Nichts fällig.</strong>
                      <p>Alle Prüfungen sind aktuell.</p>
                    </div>
                  </div>
                </Card>
              )}
              {view === 'due' && dueCount > 0 && (
                <section aria-label="Fällige Geräte">
                  {groups.map((group) => (
                    <List key={group.state}>
                      <ListHeader data-state={group.state}>
                        {group.label} · {group.items.length}
                      </ListHeader>
                      {group.items.map((i) => (
                        <ItemRow
                          key={i.id}
                          item={i}
                          categoryName={categoryName(i.categoryId)}
                          locationName={locationName(locations, i.locationId)}
                          checkAction
                          grouped
                        />
                      ))}
                    </List>
                  ))}
                </section>
              )}
              {view === 'due' && upcoming.length > 0 && (
                <section aria-label="Demnächst" data-state="upcoming">
                  <List>
                    <ListHeader>Demnächst</ListHeader>
                    {upcoming.map((i) => (
                      <ItemRow
                        key={i.id}
                        item={i}
                        categoryName={categoryName(i.categoryId)}
                        locationName={locationName(locations, i.locationId)}
                        checkAction
                        grouped
                      />
                    ))}
                  </List>
                </section>
              )}
              {!timeline && (
                <List>
                  <ListHeader>Kategorien</ListHeader>
                  {categories.map((c) => (
                    <Row key={c.id} to={paths.category(c.id)} detail>
                      <RowLabel>{c.name}</RowLabel>
                    </Row>
                  ))}
                </List>
              )}
            </>
          )
        }}
      </Loaded>
    </Page>
  )
}

// All due dates of the shown items, what is overdue first and then month by month.
function Timeline({ items, months, onMore }: { items: Item[]; months: number; onMore(shown: Item[]): void }) {
  const timeline = groupTimeline(items, today(), months)
  const section = (name: string, entries: Entry[]) => (
    <section key={name} aria-label={`Zeitplan: ${name}`}>
      <List>
        <ListHeader>{name}</ListHeader>
        {entries.map(({ item, due }) => (
          <Row key={`${item.id}-${due.kind}-${due.checkTypeId ?? ''}`} to={paths.item(item.id)} detail>
            <RowLabel>
              <h2>{item.name}</h2>
              <p>
                {due.label} · {due.date}
              </p>
            </RowLabel>
            <DueStateBadge state={due.state} />
          </Row>
        ))}
      </List>
    </section>
  )
  if (timeline.overdue.length === 0 && timeline.months.length === 0 && !timeline.hasMore) {
    return <p className="ui-empty">Keine Fälligkeiten.</p>
  }
  return (
    <>
      {timeline.overdue.length > 0 && section('Überfällig', timeline.overdue)}
      {timeline.months.map((m) => section(m.label, m.entries))}
      {timeline.hasMore && (
        <BlockButton color="medium" fill="outline" onClick={() => onMore(items)}>
          Mehr anzeigen
        </BlockButton>
      )}
    </>
  )
}
