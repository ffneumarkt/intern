import { List, ListHeader, Row, RowLabel } from '@/components/ui/list'
import { Chip } from '@/components/ui/chip'
import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import type { Due, Item } from '../api/material'
import DueStateBadge from '../components/DueStateBadge'
import Loaded from '../components/Loaded'
import MaterialViews, { loadMaterial } from '../components/MaterialViews'
import ScanAction from '../components/ScanAction'
import { groupTimeline, monthsToReveal, type Entry } from '../material/timeline'
import Page from '../components/Page'
import { content, format } from '../content'
import { paths } from '../routes'
import { useSession } from '../session'
import { today } from '../today'
import { useResource } from '../useResource'
import { BlockButton } from '../components/ui'

const copy = content.material.dueList
const common = content.site.common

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

// Only for those who check: members who only record uses are sent to Bestand, their start.
export default function TimelinePage() {
  const { canAnywhere, levelsLoaded } = useSession()
  if (!levelsLoaded) return null
  return canAnywhere('check') ? <TimelineView /> : <Navigate to={paths.materialStock} replace />
}

function TimelineView() {
  const [months, setMonths] = useState(timelineMonths)
  // The filter: a check type id, 'endOfLife', or null for everything.
  const [dueKey, setDueKey] = useState<string | null>(null)
  const resource = useResource(loadMaterial)

  return (
    <Page
      title={copy.titleTimeline}
      onRefresh={resource.reload}
      titleAction={(resource.data?.categories.length ?? 0) > 0 ? <ScanAction /> : undefined}
    >
      <MaterialViews active="timeline" data={resource.data} />
      <Loaded resource={resource}>
        {({ categories, items }) => {
          if (categories.length === 0) return <p className="ui-empty">{copy.noCategories}</p>
          return (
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
            <DueStateBadge state={due.state} care={due.kind === 'care' ? item.care : undefined} />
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
