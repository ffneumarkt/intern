import { useState } from 'react'
import { List, ListHeader, Note, Row, RowLabel } from '@/components/ui/list'
import { useParams } from 'react-router-dom'
import { listCorrections } from '../api/admin'
import { listCategories, listHistory, listItems, listLocations, moveItem, retireItem, type Item, type Location } from '../api/material'
import DueStateBadge, { ItemStateBadge } from '../components/DueStateBadge'
import { SelectField } from '../components/Field'
import { requiredMessage, showFirstInvalid } from '../components/required'
import Loaded from '../components/Loaded'
import Page from '../components/Page'
import { useDialogs } from '../components/useDialogs'
import { canRecordCare, useRecordCare } from '../material/useRecordCare'
import { content, format } from '../content'
import { locationName } from '../material/locations'
import { variantLabel } from '../material/variants'
import { paths } from '../routes'
import { useSession } from '../session'
import { useResource } from '../useResource'
import { ActionBar, AppButton, BlockButton, ErrorText } from '../components/ui'

const statusLabel = content.material.itemStatus
const copy = content.material.item
const common = content.site.common

export default function ItemPage() {
  const { itemId = '' } = useParams()
  const { can, holds } = useSession()
  const resource = useResource(async () => {
    const [categories, items, history, locations, corrections] = await Promise.all([
      listCategories(),
      listItems(),
      listHistory(itemId),
      listLocations(),
      // Only holders of the corrections right can read them; a failure here must not hide the item.
      listCorrections(itemId).catch(() => []),
    ])
    const item = items.find((i) => i.id === itemId)
    return { item, category: categories.find((c) => c.id === item?.categoryId), history, locations, corrections }
  })
  const [failed, setFailed] = useState(false)
  // Umlagern: whether its form is open, the chosen location and whether saving was tried without one.
  const [moving, setMoving] = useState(false)
  const [target, setTarget] = useState('')
  const [triedMove, setTriedMove] = useState(false)
  const { confirm } = useDialogs()
  const care = useRecordCare(resource.reload)
  const item = resource.data?.item

  const retire = async (target: Item) => {
    if (!(await confirm({ message: format(copy.retireConfirm, { name: target.name }), confirmText: copy.retire, destructive: true }))) return
    setFailed(false)
    try {
      await retireItem(target.id)
      resource.reload()
    } catch {
      setFailed(true)
    }
  }

  const move = async (target: Item, locations: Location[], to: string) => {
    setTriedMove(true)
    const destination = locations.find((l) => l.id === to)
    if (!destination) {
      showFirstInvalid()
      return
    }
    const from = locations.find((l) => l.id === target.locationId)?.name ?? common.status.emptyDash
    const moveCopy = content.material.vehicleStock
    if (!(await confirm({ message: format(moveCopy.moveConfirm, { name: target.name, from, to: destination.name }), confirmText: moveCopy.moveConfirmButton }))) return
    setFailed(false)
    try {
      await moveItem(target.id, destination.id)
      setMoving(false)
      setTarget('')
      setTriedMove(false)
      resource.reload()
    } catch {
      setFailed(true)
    }
  }

  const title = !resource.data || item ? (item?.name ?? copy.fallbackTitle) : copy.notFoundTitle
  const dash = common.status.emptyDash
  return (
    <Page title={title} back={item ? paths.category(item.categoryId) : paths.dueList} onRefresh={resource.reload}>
      <Loaded resource={resource}>
        {({ item, category, history, locations, corrections }) => {
          if (!item) return null
          const active = item.status !== 'retired'
          const showVariant = (category?.variants?.length ?? 0) > 0 || Boolean(item.variant)
          return (
            <>
              <section className="ui-card" aria-label={copy.factsAria}>
                <div className="item-head">
                  <p className="item-name">{item.name}</p>
                  <ItemStateBadge item={item} />
                </div>
                <div className="item-facts">
                  {showVariant && <p>{format(copy.facts.variant, { value: item.variant ? variantLabel(item.variant) : dash })}</p>}
                  <p>{format(copy.facts.serial, { value: item.serial ?? dash })}</p>
                  <p>{format(copy.facts.barcode, { value: item.barcode ?? dash })}</p>
                  <p>{format(copy.facts.manufacturedOn, { value: item.manufacturedOn ?? dash })}</p>
                  <p>{format(copy.facts.location, { value: locationName(locations, item.locationId) ?? dash })}</p>
                  <p>{format(copy.facts.status, { value: statusLabel[item.status] })}</p>
                  {item.note && <p>{format(copy.facts.note, { value: item.note })}</p>}
                </div>
              </section>
              {(failed || care.failed) && <ErrorText role="alert">{common.errors.saveFailed}</ErrorText>}
              <div className="ui-actionrow">
                {canRecordCare(item, can) && <AppButton onClick={() => care.record(item)}>{item.care?.done}</AppButton>}
                {can(item.categoryId, 'manage') && (
                  <AppButton color="medium" fill="outline" routerLink={paths.itemEdit(item.id)}>
                    {common.actions.edit}
                  </AppButton>
                )}
                {active && can(item.categoryId, 'use') && !moving && locations.some((l) => l.id !== item.locationId) && (
                  <AppButton color="medium" fill="outline" onClick={() => setMoving(true)}>
                    {copy.move}
                  </AppButton>
                )}
                {active && can(item.categoryId, 'check') && (
                  <AppButton color="danger" fill="outline" onClick={() => retire(item)}>
                    {copy.retire}
                  </AppButton>
                )}
              </div>
              {moving && active && (
                <section aria-label={copy.move}>
                  <List>
                    <SelectField label={copy.moveTo} value={target} onChange={setTarget} required error={triedMove && !target ? requiredMessage : undefined}>
                      {locations
                        .filter((l) => l.id !== item.locationId)
                        .map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.name}
                          </option>
                        ))}
                    </SelectField>
                  </List>
                  <div className="ui-actionrow">
                    <AppButton color="medium" fill="outline" onClick={() => setMoving(false)}>
                      {common.actions.cancel}
                    </AppButton>
                    <AppButton onClick={() => move(item, locations, target)}>{content.material.vehicleStock.moveConfirmButton}</AppButton>
                  </div>
                </section>
              )}
              <List>
                <ListHeader>{copy.duesHeader}</ListHeader>
                {item.dues.map((d) => (
                  <Row key={`${d.kind}-${d.checkTypeId}`}>
                    <RowLabel>
                      <h3>{d.label}</h3>
                      <p>{d.date}</p>
                    </RowLabel>
                    <DueStateBadge state={d.state} />
                  </Row>
                ))}
              </List>
              <List>
                <ListHeader>{copy.historyHeader}</ListHeader>
                {history.map((h, index) => {
                  // Moves are not corrected; uses and checks are.
                  const correctable = holds('corrections') && h.kind !== 'move'
                  return (
                    <Row key={index} to={correctable ? paths.correction(item.id, h.kind, h.id) : undefined} detail={correctable}>
                      <RowLabel>
                        <h3>{h.title}</h3>
                        <p>{h.detail}</p>
                      </RowLabel>
                      <Note slot="end">{h.date}</Note>
                    </Row>
                  )
                })}
              </List>
              {corrections.length > 0 && (
                <List>
                  <ListHeader>{copy.correctionsHeader}</ListHeader>
                  {corrections.map((c) => (
                    <Row key={c.id}>
                      <RowLabel>
                        {format(copy.correctedBy, { name: c.adminName })}
                        <p>{c.action === 'delete' ? copy.correctionDeleted : copy.correctionEdited}</p>
                      </RowLabel>
                      <Note slot="end">{c.date}</Note>
                    </Row>
                  ))}
                </List>
              )}
              {active && (
                // The two main actions, one above the other and equally prominent; the check in its own green, the use in the red of the app.
                <ActionBar>
                  {can(item.categoryId, 'check') && (
                    <BlockButton color="check" routerLink={paths.recordCheck(item.id)}>
                      {copy.recordCheck}
                    </BlockButton>
                  )}
                  <BlockButton routerLink={paths.recordUseFor(item.id)}>{copy.recordUse}</BlockButton>
                </ActionBar>
              )}
            </>
          )
        }}
      </Loaded>
    </Page>
  )
}
