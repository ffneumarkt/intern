import { List, ListHeader, Row, RowLabel } from '@/components/ui/list'
import { useState } from 'react'
import { saveStockGoals, type Item, type Location, type StockGoal, type StockGoalInput } from '../api/material'
import { content, format } from '../content'
import { evaluateStock, vehicleLocations, type VariantStock } from '../material/stock'
import { variantLabel } from '../material/variants'
import { useBusy } from '../useBusy'
import { Field } from './Field'
import StockBars from './StockBars'
import { ActionBar, BlockButton, ErrorText, Hint } from './ui'

interface Props {
  categoryId: string
  categoryName: string
  items: Item[]
  locations: Location[]
  variants: string[]
  goals: StockGoal[]
  canManage: boolean
  onGoalsChanged(): void
}

const copy = content.material.stock
const common = content.site.common

const goalKey = (locationId: string, variant: string) => `${locationId}\u0000${variant}`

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

// Per-location stock evaluation grouped by mount/item variant, with inline goal editing for manage users.
export default function StockEvaluation({
  categoryId,
  categoryName,
  items,
  locations,
  variants,
  goals,
  canManage,
  onGoalsChanged,
}: Props) {
  const evaluation = evaluateStock(items, locations, variants, goals)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const { busy, once } = useBusy()

  const startEdit = () => {
    const initial: Record<string, string> = {}
    for (const loc of evaluation.locations) {
      for (const row of loc.rows) {
        initial[goalKey(loc.location.id, row.variant)] = row.target > 0 ? String(row.target) : ''
      }
    }
    setDraft(initial)
    setError(null)
    setEditing(true)
  }

  const saveGoals = () =>
    once(async () => {
      setError(null)
      try {
        const nextGoals: StockGoalInput[] = []
        for (const loc of evaluation.locations) {
          for (const row of loc.rows) {
            const raw = (draft[goalKey(loc.location.id, row.variant)] ?? '').trim()
            const parsed = raw === '' ? 0 : Math.max(0, Math.floor(Number(raw) || 0))
            if (parsed > 0) {
              nextGoals.push({ locationId: loc.location.id, variant: row.variant, target: parsed })
            }
          }
        }
        await saveStockGoals(categoryId, nextGoals)
        setEditing(false)
        onGoalsChanged()
      } catch {
        setError(common.errors.saveFailed)
      }
    })

  if (editing) {
    return (
      <>
        {evaluation.locations.map((loc) => (
          <section key={loc.location.id} aria-label={loc.location.name}>
            <List>
              <ListHeader>{loc.location.name}</ListHeader>
              {evaluation.variants.map((variant) => {
                const key = goalKey(loc.location.id, variant)
                return (
                  <Field
                    key={variant}
                    label={format(copy.goalInputLabel, { variant: variantLabel(variant) })}
                    type="number"
                    inputMode="numeric"
                    value={draft[key] ?? ''}
                    onChange={(value) => setDraft((prev) => ({ ...prev, [key]: value }))}
                  />
                )
              })}
            </List>
          </section>
        ))}
        <ErrorText>{error}</ErrorText>
        <ActionBar>
          <BlockButton disabled={busy} onClick={saveGoals}>
            {common.actions.save}
          </BlockButton>
          <BlockButton color="medium" fill="outline" disabled={busy} onClick={() => setEditing(false)}>
            {common.actions.cancel}
          </BlockButton>
        </ActionBar>
      </>
    )
  }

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

      {canManage && (
        <ActionBar>
          <BlockButton fill="outline" onClick={startEdit}>
            {copy.editGoals}
          </BlockButton>
        </ActionBar>
      )}
    </>
  )
}
