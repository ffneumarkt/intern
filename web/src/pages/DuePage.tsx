import { List, ListHeader } from '@/components/ui/list'
import { CircleCheck } from 'lucide-react'
import { Chip } from '@/components/ui/chip'
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import type { Item, Location } from '../api/material'
import type { DueState } from '../components/DueStateBadge'
import ItemRow from '../components/ItemRow'
import Loaded from '../components/Loaded'
import MaterialViews, { loadMaterial } from '../components/MaterialViews'
import ScanAction from '../components/ScanAction'
import { maxLeadDays } from '../components/notificationText'
import { locationName } from '../material/locations'
import Page from '../components/Page'
import { content, format } from '../content'
import { paths } from '../routes'
import { addDays, today } from '../today'
import { useResource } from '../useResource'
import { Card, ErrorText } from '../components/ui'
import { useRecordCare } from '../material/useRecordCare'

const copy = content.material.dueList
const common = content.site.common

// The groups of the due list: what a use left to do first, then by urgency.
const urgencyGroups: { state: DueState; states: DueState[]; label: string }[] = [
  { state: 'care', states: ['care', 'waiting', 'toCheck'], label: content.material.dueStates.care },
  { state: 'overdue', states: ['overdue'], label: content.material.dueStates.overdue },
  { state: 'dueToday', states: ['dueToday'], label: content.material.dueStates.dueToday },
  { state: 'dueSoon', states: ['dueSoon'], label: content.material.dueStates.dueSoon },
]

// An overdue item on a vehicle must not be taken on an operation: its row says where it is.
const vehicleWarning = (item: Item, locations: Location[]) => {
  const place = locations.find((l) => l.id === item.locationId)
  return item.dueState === 'overdue' && place && !place.isDefault ? format(copy.onVehicle, { name: place.name }) : undefined
}

export default function DuePage() {
  const [category, setCategory] = useState<string | null>(null)
  const resource = useResource(loadMaterial)
  const care = useRecordCare(resource.reload)
  const navigate = useNavigate()
  // The filter lives in the URL, so a notification tap on the open list changes it too.
  const param = new URLSearchParams(useLocation().search).get('geraete')
  const only = param ? new Set(param.split(',').filter(Boolean)) : null

  return (
    <Page
      title={copy.titleDue}
      onRefresh={resource.reload}
      titleAction={!only && (resource.data?.categories.length ?? 0) > 0 ? <ScanAction /> : undefined}
    >
      {!only && <MaterialViews active="due" data={resource.data} />}
      <Loaded resource={resource}>
        {({ categories, items, locations }) => {
          if (categories.length === 0) return <p className="ui-empty">{copy.noCategories}</p>
          const visible = items.filter((i) => i.status !== 'retired' && (!category || i.categoryId === category) && (!only || only.has(i.id)))
          const groups = urgencyGroups
            .map((g) => ({ ...g, items: visible.filter((i) => g.states.includes(i.dueState)) }))
            .filter((g) => g.items.length > 0)
          const dueCount = groups.reduce((n, g) => n + g.items.length, 0)
          const categoryName = (id: string) => categories.find((c) => c.id === id)?.name
          // A reminder can come weeks before an item is "bald fällig". Such items show up only when the list
          // is filtered by a notification; later due dates, such as after a check, count as done.
          const horizon = addDays(today(), maxLeadDays)
          const upcoming = only ? visible.filter((i) => i.dueState === 'ok' && (i.dues[0]?.date ?? '9999') <= horizon) : []
          // In the group after a use the pill names the step; only a ready item is checked from here.
          const row = (i: Item, inCare = false) => (
            <ItemRow
              key={i.id}
              item={i}
              categoryName={categoryName(i.categoryId)}
              locationName={locationName(locations, i.locationId)}
              warning={vehicleWarning(i, locations)}
              checkAction={!inCare || i.dueState === 'toCheck'}
              grouped={!inCare}
              onCare={inCare ? care.record : undefined}
            />
          )

          return (
            <>
              {!only && (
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
                  <Chip onClick={() => navigate(paths.materialDue, { replace: true })}>{copy.showAll}</Chip>
                </div>
              )}
              {only && upcoming.length === 0 && dueCount === 0 && <p className="ui-empty">{copy.notificationDone}</p>}
              {!only && dueCount === 0 && (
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
              {care.failed && <ErrorText role="alert">{common.errors.saveFailed}</ErrorText>}
              {dueCount > 0 && (
                <section aria-label={copy.dueItemsSectionAria}>
                  {groups.map((group) => (
                    <List key={group.state}>
                      <ListHeader data-state={group.state}>
                        {group.label} · {group.items.length}
                      </ListHeader>
                      {group.items.map((i) => row(i, group.state === 'care'))}
                    </List>
                  ))}
                </section>
              )}
              {upcoming.length > 0 && (
                <section aria-label={copy.upcomingHeading} data-state="upcoming">
                  <List>
                    <ListHeader>{copy.upcomingHeading}</ListHeader>
                    {upcoming.map((i) => row(i))}
                  </List>
                </section>
              )}
            </>
          )
        }}
      </Loaded>
    </Page>
  )
}
