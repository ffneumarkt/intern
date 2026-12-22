import { Link, useNavigate } from 'react-router-dom'
import { Row, RowLabel } from '@/components/ui/list'
import type { Item } from '../api/material'
import { content } from '../content'
import { paths } from '../routes'
import { useSession } from '../session'
import DueStateBadge from './DueStateBadge'
import { AppButton } from './ui'

// `checkAction` adds a trailing „Prüfen“ capsule that opens the check form of the item directly, for those who may check it.
// `grouped` omits the redundant status pill when the surrounding section header already names the urgency group.
export default function ItemRow({
  item,
  categoryName,
  locationName,
  checkAction,
  grouped,
  warning,
}: {
  item: Item
  categoryName?: string
  locationName?: string
  checkAction?: boolean
  grouped?: boolean
  // A red note in the second line, such as where an overdue item is.
  warning?: string
}) {
  const { can } = useSession()
  const navigate = useNavigate()
  const next = item.dues.find((d) => d.state === item.dueState)
  const retired = item.status === 'retired'
  const canCheck = checkAction && !retired && can(item.categoryId, 'check')
  const state = retired ? 'retired' : item.dueState

  const subtitle = (
    <p>
      {categoryName ? `${categoryName} · ` : ''}
      {item.variant ? `${item.variant} · ` : ''}
      {retired ? content.material.itemStatus.retired : next ? `${next.label}: ${next.date}` : ''}
      {item.status === 'defective' ? ` · ${content.material.itemRow.defectSuffix}` : ''}
      {locationName && !warning ? ` · ${locationName}` : ''}
      {warning && (
        <>
          {' · '}
          <span className="item-row-warning">{warning}</span>
        </>
      )}
    </p>
  )

  const badge = grouped ? null : retired ? (
    <span className="ui-pill" data-tone="muted" slot="end">
      {content.material.itemStatus.retired}
    </span>
  ) : (
    <DueStateBadge state={item.dueState} />
  )

  if (!canCheck) {
    return (
      <Row to={paths.item(item.id)} detail className="item-row" data-state={state}>
        <RowLabel>
          <h2>{item.name}</h2>
          {subtitle}
        </RowLabel>
        {badge}
      </Row>
    )
  }

  // Keep „Prüfen“ as a trailing sibling of the stretched row link instead of nesting a <button> inside an <a>,
  // keeping every due row a sleek 2 lines with a right-aligned iOS action capsule.
  return (
    <Row
      className="item-row item-row--split"
      data-state={state}
      onClickCapture={(e) => {
        if ((e.target as Element).closest('a, button')) return
        navigate(paths.item(item.id))
      }}
    >
      <RowLabel>
        <Link to={paths.item(item.id)} className="item-row-link">
          <h2>{item.name}</h2>
          {subtitle}
        </Link>
      </RowLabel>
      {badge}
      <AppButton
        size="small"
        color="check"
        fill="outline"
        slot="end"
        className="item-row-check"
        onClick={() => navigate(paths.recordCheckFromList(item.id))}
      >
        {content.material.itemRow.checkAction}
      </AppButton>
    </Row>
  )
}
