import { List, ListHeader, Row, RowLabel } from '@/components/ui/list'
import { CircleCheck, ScanBarcode } from 'lucide-react'
import { Chip } from '@/components/ui/chip'
import { Segment, SegmentButton } from '@/components/ui/segment'
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { listCategories, listItems, listLocations, listStockGoals, type Due, type Item } from '../api/material'
import DueStateBadge, { type DueState } from '../components/DueStateBadge'
import ItemRow from '../components/ItemRow'
import Loaded from '../components/Loaded'
import StockChart from '../components/StockChart'
import { maxLeadDays } from '../components/notificationText'
import { locationName } from '../material/locations'
import { hasStock } from '../material/stock'
import { groupTimeline, monthsToReveal, type Entry } from '../material/timeline'
import Page from '../components/Page'
import { content, format } from '../content'
import { paths } from '../routes'
import { addDays, today } from '../today'
import { useResource } from '../useResource'
import { BlockButton, Card } from '../components/ui'

const copy = content.material.dueList
const common = content.site.common

// The urgency groups of the due list, most urgent first.
const urgencyGroups: { state: DueState; label: string }[] = [
  { state: 'overdue', label: content.material.dueStates.overdue },
  { state: 'dueToday', label: content.material.dueStates.dueToday },
  { state: 'dueSoon', label: content.material.dueStates.dueSoon },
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
  return [...kinds].map(([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label, content.site.app.sortLocale))
}

const load = async () => {
  const [categories, items, locations, stockGoals] = await Promise.all([
    listCategories(),
    listItems(),
    listLocations(),
    listStockGoals(),
  ])
  return { categories, items, locations, stockGoals }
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
      title={timeline ? copy.titleTimeline : copy.titleDue}
      onRefresh={resource.reload}
      titleAction={
        !only && (resource.data?.categories.length ?? 0) > 0 ? (
          <Link to={paths.recordUse} className="scan-action" title={copy.scanActionTitle} aria-label={copy.scanActionTitle}>
            <ScanBarcode aria-hidden="true" />
            <span aria-hidden="true">{copy.scanActionLabel}</span>
          </Link>
        ) : undefined
      }
    >
      <Loaded resource={resource}>
        {({ categories, items, locations, stockGoals }) => {
          if (categories.length === 0) return <p className="ui-empty">{copy.noCategories}</p>
          const visible = items.filter((i) => i.status !== 'retired' && (!category || i.categoryId === category) && (!only || only.has(i.id)))
          const groups = urgencyGroups
            .map((g) => ({ ...g, items: visible.filter((i) => i.dueState === g.state) }))
            .filter((g) => g.items.length > 0)
          const dueCount = groups.reduce((n, g) => n + g.items.length, 0)
          const categoryName = (id: string) => categories.find((c) => c.id === id)?.name
          const chartCategories =
            !only && view === 'due'
              ? categories.filter((c) => (!category || c.id === category) && hasStock(c, stockGoals))
              : []
          // A reminder can come weeks before an item is "bald fällig". Such items show up only when the list
          // is filtered by a notification; later due dates, such as after a check, count as done.
          const horizon = addDays(today(), maxLeadDays)
          const upcoming = only ? visible.filter((i) => i.dueState === 'ok' && (i.dues[0]?.date ?? '9999') <= horizon) : []

          return (
            <>
              {!only && (
                <Segment value={view}>
                  <SegmentButton value="due" onClick={() => setView('due')}>
                    {copy.titleDue}
                  </SegmentButton>
                  <SegmentButton value="timeline" onClick={() => setView('timeline')}>
                    {copy.titleTimeline}
                  </SegmentButton>
                </Segment>
              )}
              {!timeline && (
                <div className="ui-chips">
                  <Chip outline={category !== null} onClick={() => setCategory(null)}>
                    {common.actions.all}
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
                  <Chip onClick={() => navigate(paths.dueList, { replace: true })}>{copy.showAll}</Chip>
                </div>
              )}
              {only && upcoming.length === 0 && dueCount === 0 && (
                <p className="ui-empty">{copy.notificationDone}</p>
              )}
              {timeline && (
                <>
                  <div className="ui-chips" role="group" aria-label={copy.dueKindFilterAria}>
                    <Chip outline={dueKey !== null} onClick={() => setDueKey(null)}>
                      {common.actions.all}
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
                      <strong>{copy.allOkHeading}</strong>
                      <p>{copy.allOkBody}</p>
                    </div>
                  </div>
                </Card>
              )}
              {view === 'due' && dueCount > 0 && (
                <section aria-label={copy.dueItemsSectionAria}>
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
                <section aria-label={copy.upcomingHeading} data-state="upcoming">
                  <List>
                    <ListHeader>{copy.upcomingHeading}</ListHeader>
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
              {chartCategories.map((c) => (
                <StockChart key={c.id} category={c} items={items} locations={locations} goals={stockGoals} showLink />
              ))}
              {!timeline && (
                <List>
                  <ListHeader>{copy.categoriesHeading}</ListHeader>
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
    <section key={name} aria-label={format(copy.timelineSectionAria, { name })}>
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
    return <p className="ui-empty">{copy.timelineEmpty}</p>
  }
  return (
    <>
      {timeline.overdue.length > 0 && section(content.material.dueStates.overdue, timeline.overdue)}
      {timeline.months.map((m) => section(m.label, m.entries))}
      {timeline.hasMore && (
        <BlockButton color="medium" fill="outline" onClick={() => onMore(items)}>
          {common.actions.showMore}
        </BlockButton>
      )}
    </>
  )
}
