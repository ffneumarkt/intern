import { content, format } from '../content'
import type { LocationStock, VariantStock } from '../material/stock'
import { variantLabel } from '../material/variants'

const stockCopy = content.material.stock
const chartCopy = stockCopy.chart

const segmentTitle = { filled: 'segmentPresent', missing: 'segmentMissing', excess: 'segmentExcess' } as const

const widthPct = (value: number, scaleMax: number) => `${(value / scaleMax) * 100}%`

function barAriaLabel(locationName: string, row: VariantStock): string {
  const variant = variantLabel(row.variant)
  if (row.target <= 0) {
    return format(chartCopy.barAriaNoGoal, { location: locationName, variant, actual: row.actual })
  }
  if (row.missing > 0) {
    return format(chartCopy.barAriaShort, {
      location: locationName,
      variant,
      actual: row.actual,
      target: row.target,
      missing: row.missing,
    })
  }
  if (row.excess > 0) {
    return format(chartCopy.barAriaExcess, {
      location: locationName,
      variant,
      actual: row.actual,
      target: row.target,
      excess: row.excess,
    })
  }
  return format(chartCopy.barAriaExact, {
    location: locationName,
    variant,
    actual: row.actual,
    target: row.target,
  })
}

function rowTone(row: VariantStock): 'ok' | 'short' | 'excess' | 'muted' {
  if (row.target <= 0) return 'muted'
  if (row.missing > 0) return 'short'
  if (row.excess > 0) return 'excess'
  return 'ok'
}

function rowValue(row: VariantStock): string {
  if (row.target <= 0) return format(stockCopy.actualOnly, { actual: row.actual })
  if (row.excess > 0) {
    return format(stockCopy.actualWithExcess, { actual: row.actual, target: row.target, excess: row.excess })
  }
  return format(stockCopy.actualVsTarget, { actual: row.actual, target: row.target })
}

// Stacked horizontal bars of one location's stock per variant: present (green), missing (red) and excess above the
// goal (blue). Every row is scaled against the location's own largest row, so the goals line up. Variants with
// neither a goal nor an item are left out; overdue and defective items are noted under their row.
export default function StockBars({ stock }: { stock: LocationStock }) {
  const rows = stock.rows.filter((r) => r.target > 0 || r.actual > 0 || r.unusable > 0)
  const carMax = Math.max(1, ...rows.map((r) => r.filled + r.missing + r.excess))
  const name = stock.location.name
  return (
    <div className="stock-chart-group" data-location={name}>
      {rows.map((row) => {
        const notes = [
          row.overdue > 0 ? format(stockCopy.overdueNote, { count: row.overdue }) : null,
          row.care > 0 ? format(stockCopy.careNote, { count: row.care }) : null,
          row.defective > 0 ? format(stockCopy.defectiveNote, { count: row.defective }) : null,
        ].filter(Boolean)
        return (
          <div key={row.variant} className="stock-chart-row" data-variant={row.variant}>
            <span className="stock-chart-label">{variantLabel(row.variant)}</span>
            <div className="stock-chart-track" role="img" aria-label={barAriaLabel(name, row)}>
              {(['filled', 'missing', 'excess'] as const).map(
                (segment) =>
                  row[segment] > 0 && (
                    <span
                      key={segment}
                      className="stock-chart-seg"
                      data-segment={segment}
                      data-count={row[segment]}
                      style={{ width: widthPct(row[segment], carMax) }}
                      title={format(chartCopy[segmentTitle[segment]], { count: row[segment] })}
                    />
                  ),
              )}
            </div>
            <span className="stock-chart-value" data-tone={rowTone(row)}>
              {rowValue(row)}
            </span>
            {notes.length > 0 && <span className="stock-chart-note">{notes.join(' · ')}</span>}
          </div>
        )
      })}
    </div>
  )
}
