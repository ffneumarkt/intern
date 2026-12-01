import { AppButton } from './ui'
import { Row, RowLabel } from '@/components/ui/list'
import { useNavigate } from 'react-router-dom'
import type { Item } from '../api/material'
import { paths } from '../routes'
import { useSession } from '../session'
import DueStateBadge from './DueStateBadge'

// `checkAction` adds a „Prüfen“ button that opens the check form of the item directly, for those who may check it.
export default function ItemRow({ item, categoryName, locationName, checkAction }: { item: Item; categoryName?: string; locationName?: string; checkAction?: boolean }) {
  const { can } = useSession()
  const navigate = useNavigate()
  const next = item.dues.find((d) => d.state === item.dueState)
  const retired = item.status === 'retired'
  const canCheck = checkAction && !retired && can(item.categoryId, 'check')
  return (
    <Row to={paths.item(item.id)} detail className="item-row" data-state={retired ? 'retired' : item.dueState}>
      <RowLabel>
        <h2>{item.name}</h2>
        <p>
          {categoryName ? `${categoryName} · ` : ''}
          {retired ? 'Ausgeschieden' : next ? `${next.label}: ${next.date}` : ''}
          {item.status === 'defective' ? ' · Mangel' : ''}
          {locationName ? ` · ${locationName}` : ''}
        </p>
        {canCheck && (
          <AppButton
            size="small"
            color="check"
            fill="outline"
            className="item-row-check"
            onClick={(e) => {
              // The rest of the row opens the item page; this button must not.
              e.preventDefault()
              e.stopPropagation()
              navigate(paths.recordCheckFromList(item.id))
            }}
          >
            Prüfen
          </AppButton>
        )}
      </RowLabel>
      {retired ? (
        <span className="ui-pill" data-tone="muted" slot="end">
          Ausgeschieden
        </span>
      ) : (
        <DueStateBadge state={item.dueState} />
      )}
    </Row>
  )
}
