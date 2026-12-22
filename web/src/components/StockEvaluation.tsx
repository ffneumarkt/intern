import { List, ListHeader, Row, RowLabel } from '@/components/ui/list'
import type { Item, Location, StockGoal } from '../api/material'
import { content, format } from '../content'
import { evaluateStock, vehicleLocations, type VariantStock } from '../material/stock'
import { variantLabel } from '../material/variants'
import StockBars from './StockBars'
import { Hint } from './ui'

interface Props {
  categoryName: string
  items: Item[]
  locations: Location[]
  variants: string[]
  goals: StockGoal[]
}

const copy = content.material.stock

function StockRow({ row }: { row: VariantStock }) {
  const details = [
    row.missing > 0 ? format(copy.missingCount, { missing: row.missing }) : null,
    row.excess > 0 ? format(copy.excessCount, { excess: row.excess }) : null,
    row.overdue > 0 ? format(copy.overdueNote, { count: row.overdue }) : null,
    row.care > 0 ? format(copy.careNote, { count: row.care }) : null,
    row.defective > 0 ? format(copy.defectiveNote, { count: row.defective }) : null,
  ].filter(Boolean)
  const tone = row.status === 'short' ? 'danger' : row.excess > 0 ? 'excess' : row.status === 'ok' ? 'ok' : 'muted'
  const badge =
    row.target > 0
      ? format(copy.actualVsTarget, { actual: row.actual, target: row.target })
      : format(copy.actualOnly, { actual: row.actual })

  return (
    <Row>
      <RowLabel>
        <h3>{variantLabel(row.variant)}</h3>
        {details.length > 0 && <p>{details.join(' · ')}</p>}
      </RowLabel>
      <span className="ui-pill" data-tone={tone} slot="end">
        {badge}
      </span>
    </Row>
  )
}

// Per-location stock evaluation grouped by mount/item variant; the targets are set in Verwaltung.
export default function StockEvaluation({ categoryName, items, locations, variants, goals }: Props) {
  const evaluation = evaluateStock(items, locations, variants, goals)

  return (
    <>
      {vehicleLocations(evaluation).length > 0 && (
        <section className="ui-card stock-chart" aria-label={format(content.material.stock.chart.title, { category: categoryName })}>
          <div className="stock-chart-groups">
            {vehicleLocations(evaluation).map((l) => (
              <div key={l.location.id}>
                <div className="stock-chart-group-head">
                  <h3>{l.location.name}</h3>
                </div>
                <StockBars stock={l} />
              </div>
            ))}
          </div>
        </section>
      )}
      {!evaluation.hasGoals && <Hint>{copy.noGoalsHint}</Hint>}

      <section aria-label={copy.summaryHeader}>
        <List>
          <ListHeader>{copy.summaryHeader}</ListHeader>
          {evaluation.totals.rows.map((row) => (
            <StockRow key={row.variant} row={row} />
          ))}
          {evaluation.totals.unassigned > 0 && (
            <Row>
              <RowLabel>
                <h3>{copy.unassignedVariant}</h3>
              </RowLabel>
              <span className="ui-pill" data-tone="warn" slot="end">
                {evaluation.totals.unassigned}
              </span>
            </Row>
          )}
          {evaluation.totals.noLocation > 0 && (
            <Row>
              <RowLabel>
                <h3>{copy.noLocationHeader}</h3>
              </RowLabel>
              <span className="ui-pill" data-tone="warn" slot="end">
                {evaluation.totals.noLocation}
              </span>
            </Row>
          )}
        </List>
      </section>

      {evaluation.locations.map((loc) => (
        <section key={loc.location.id} aria-label={loc.location.name}>
          <List>
            <ListHeader>{loc.location.name}</ListHeader>
            {loc.rows.map((row) => (
              <StockRow key={row.variant} row={row} />
            ))}
            {loc.unassigned > 0 && (
              <Row>
                <RowLabel>
                  <h3>{copy.unassignedVariant}</h3>
                </RowLabel>
                <span className="ui-pill" data-tone="warn" slot="end">
                  {loc.unassigned}
                </span>
              </Row>
            )}
          </List>
        </section>
      ))}
    </>
  )
}
