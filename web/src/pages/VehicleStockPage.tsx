import { List, ListHeader, Row, RowLabel } from '@/components/ui/list'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { moveItem, type Item, type Location } from '../api/material'
import { ItemStateBadge } from '../components/DueStateBadge'
import Loaded from '../components/Loaded'
import { loadMaterial } from '../components/MaterialViews'
import Page from '../components/Page'
import { AppButton, ErrorText } from '../components/ui'
import { useDialogs } from '../components/useDialogs'
import { content, format } from '../content'
import { available, evaluateStock, isUnusable, stockByLocation } from '../material/stock'
import { variantLabel } from '../material/variants'
import { paths } from '../routes'
import { useSession } from '../session'
import { useResource } from '../useResource'

const copy = content.material.vehicleStock

// One vehicle: what is on it (unusable first, with the way to the workshop), what is missing and which valid items
// elsewhere can fill the gap.
export default function VehicleStockPage() {
  const { locationId = '' } = useParams()
  // Opened from a card on Start: back leads there.
  const fromStart = useSearchParams()[0].get('von') === 'start'
  const resource = useResource(loadMaterial)
  const { can } = useSession()
  const { confirm } = useDialogs()
  const [failed, setFailed] = useState(false)
  const vehicle = resource.data?.locations.find((l) => l.id === locationId)

  const move = async (item: Item, from: Location | undefined, to: Location) => {
    const message = format(copy.moveConfirm, { name: item.name, from: from?.name ?? content.site.common.status.emptyDash, to: to.name })
    if (!(await confirm({ message, confirmText: copy.moveConfirmButton }))) return
    setFailed(false)
    try {
      await moveItem(item.id, to.id)
      await resource.reload()
    } catch {
      setFailed(true)
    }
  }

  const title = !resource.data || vehicle ? (vehicle?.name ?? copy.fallbackTitle) : copy.fallbackTitle
  return (
    <Page title={title} back={fromStart ? paths.start : paths.materialStock} onRefresh={resource.reload}>
      <Loaded resource={resource}>
        {({ categories, items, locations, stockGoals }) => {
          if (!vehicle) return <p className="ui-empty">{copy.notFound}</p>
          const workshop = locations.find((l) => l.isDefault)
          const placeOf = (i: Item) => locations.find((l) => l.id === i.locationId)
          const parts = stockByLocation(categories, items, locations, stockGoals).vehicles.find((v) => v.location.id === vehicle.id)?.categories ?? []
          return (
            <>
              <ErrorText role="alert">{failed ? content.site.common.errors.saveFailed : ''}</ErrorText>
              {parts.map(({ category, stock }) => {
                const mayMove = can(category.id, 'use')
                const ofCategory = items.filter((i) => i.categoryId === category.id)
                const here = ofCategory
                  .filter((i) => i.status !== 'retired' && i.locationId === vehicle.id)
                  .sort((a, b) => Number(isUnusable(b)) - Number(isUnusable(a)) || a.name.localeCompare(b.name, content.site.app.sortLocale))
                const gaps = stock.rows.filter((r) => r.missing > 0)
                const evaluation = evaluateStock(ofCategory, locations, category.variants ?? [], stockGoals.filter((g) => g.categoryId === category.id))
                const offers = gaps.flatMap((r) => available(r.variant, vehicle.id, evaluation, [...ofCategory].sort(byNextDue))).sort(byNextDue)
                return (
                  <div key={category.id} className="vehicle-stock">
                    <h2 className="vehicle-stock-category">{category.name}</h2>
                    <section aria-label={format(copy.hereAria, { category: category.name })}>
                      {here.length === 0 && (
                        <List>
                          <ListHeader>{copy.here}</ListHeader>
                          <p className="ui-empty">{copy.nothingHere}</p>
                        </List>
                      )}
                      {byVariant(copy.here, here, evaluation.variants).map((group) => (
                        <List key={group.header}>
                          <ListHeader>{group.header}</ListHeader>
                          {group.items.map((i) => (
                            <ItemLine
                              key={i.id}
                              item={i}
                              action={mayMove && workshop && workshop.id !== vehicle.id && isUnusable(i) ? { label: copy.toWorkshop, run: () => move(i, vehicle, workshop) } : undefined}
                            />
                          ))}
                        </List>
                      ))}
                    </section>
                    {gaps.length > 0 && (
                      <section aria-label={format(copy.missingAria, { category: category.name })}>
                        <List>
                          <ListHeader>{copy.missing}</ListHeader>
                          {gaps.map((r) => (
                            <Row key={r.variant}>
                              <RowLabel>{format(copy.missingLine, { count: r.missing, variant: variantLabel(r.variant) })}</RowLabel>
                            </Row>
                          ))}
                        </List>
                      </section>
                    )}
                    {offers.length > 0 && (
                      <section aria-label={format(copy.availableAria, { category: category.name })}>
                        {byVariant(copy.available, offers, evaluation.variants).map((group) => (
                          <List key={group.header}>
                            <ListHeader>{group.header}</ListHeader>
                            {group.items.map((i) => (
                              <ItemLine
                                key={i.id}
                                item={i}
                                where={placeOf(i)?.name}
                                hideOk
                                action={mayMove ? { label: copy.toVehicle, run: () => move(i, placeOf(i), vehicle) } : undefined}
                              />
                            ))}
                          </List>
                        ))}
                      </section>
                    )}
                  </div>
                )
              })}
            </>
          )
        }}
      </Loaded>
    </Page>
  )
}

// The next date an item needs a check or ends its life; a defect is not a date to plan with.
const nextDue = (item: Item) => item.dues.find((d) => d.kind !== 'defect')

// The nearest date first, so what runs out soonest is used first; items without a date come last.
const byNextDue = (a: Item, b: Item) =>
  (nextDue(a)?.date ?? '9999').localeCompare(nextDue(b)?.date ?? '9999') || a.name.localeCompare(b.name, content.site.app.sortLocale)

// The items of a section, one list per variant in the order of the category and those without one last.
function byVariant(section: string, items: Item[], variants: string[]): { header: string; items: Item[] }[] {
  return [...variants, '']
    .map((variant) => ({
      header: format(copy.groupHeader, { section, variant: variant ? variantLabel(variant) : copy.withoutVariant }),
      items: items.filter((i) => (i.variant?.trim() ?? '') === variant),
    }))
    .filter((group) => group.items.length > 0)
}

// The header of its group names the variant. The next date helps to pick the right item.
// `hideOk` leaves out the badge of an item that is fine, where only usable items are listed.
function ItemLine({ item, where, hideOk, action }: { item: Item; where?: string; hideOk?: boolean; action?: { label: string; run(): void } }) {
  const next = nextDue(item)
  return (
    <Row className="item-row item-row--split" data-state={isUnusable(item) ? 'overdue' : item.dueState}>
      <RowLabel>
        <Link to={paths.item(item.id)} className="item-row-link">
          <h3>{item.name}</h3>
          {where && <p>{where}</p>}
          {next && (
            <p>
              {next.label}: {next.date}
            </p>
          )}
        </Link>
      </RowLabel>
      {item.status === 'defective' ? (
        <span className="ui-pill" data-tone="danger" slot="end">
          {content.material.itemStatus.defective}
        </span>
      ) : (
        !(hideOk && item.dueState === 'ok') && <ItemStateBadge item={item} />
      )}
      {action && (
        <AppButton size="small" fill="outline" color={isUnusable(item) ? 'danger' : 'check'} slot="end" className="item-row-check" onClick={action.run}>
          {action.label}
        </AppButton>
      )}
    </Row>
  )
}
