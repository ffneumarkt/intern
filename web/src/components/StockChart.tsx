import { Link } from 'react-router-dom'
import type { Category, Item, Location, StockGoal } from '../api/material'
import { content, format } from '../content'
import { evaluateStock, vehicleLocations, type VariantStock } from '../material/stock'
import { variantLabel } from '../material/variants'
import { paths } from '../routes'

interface Props {
  category: Pick<Category, 'id' | 'name' | 'variants'>
  items: Item[]
  locations: Location[]
  goals: StockGoal[]
  showLink?: boolean
}

const stockCopy = content.material.stock
const chartCopy = stockCopy.chart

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

// Stacked horizontal bar chart showing operational stock per vehicle and variant: present (green), missing (red),
// and excess above target (blue).
export default function StockChart({ category, items, locations, goals, showLink = true }: Props) {
  const categoryItems = items.filter((i) => i.categoryId === category.id)
  const categoryGoals = goals.filter((g) => g.categoryId === category.id)
  const evaluation = evaluateStock(categoryItems, locations, category.variants ?? [], categoryGoals)
  const vehicles = vehicleLocations(evaluation)

  if (vehicles.length === 0 || evaluation.variants.length === 0) return null

  const title = format(chartCopy.title, { category: category.name })

  return (
    <section className="ui-card stock-chart" aria-label={title}>
      <div className="stock-chart-head">
        <h2>{title}</h2>
        {showLink && (
          <Link to={paths.categoryStock(category.id)} className="stock-chart-link">
            {chartCopy.detailsLink}
          </Link>
        )}
      </div>

      <ul className="stock-chart-legend" aria-label={chartCopy.legendAria}>
        <li>
          <span className="stock-chart-dot" data-segment="filled" aria-hidden="true" />
          <span>{chartCopy.present}</span>
        </li>
        <li>
          <span className="stock-chart-dot" data-segment="missing" aria-hidden="true" />
          <span>{chartCopy.missing}</span>
        </li>
        <li>
          <span className="stock-chart-dot" data-segment="excess" aria-hidden="true" />
          <span>{chartCopy.excess}</span>
        </li>
      </ul>

      <div className="stock-chart-groups">
        {vehicles.map((loc) => {
          // Scale every variant row of a vehicle against that vehicle's own max (including any excess),
          // so each car fills 100% at its own target and excess aligns across both mount types.
          const carMax = Math.max(1, ...loc.rows.map((r) => r.filled + r.missing + r.excess))
          const groupTotal =
            loc.totalTarget > 0
              ? format(stockCopy.actualVsTarget, { actual: loc.totalActual, target: loc.totalTarget })
              : format(stockCopy.actualOnly, { actual: loc.totalActual })

          return (
            <div key={loc.location.id} className="stock-chart-group" data-location={loc.location.name}>
              <div className="stock-chart-group-head">
                <h3>{loc.location.name}</h3>
                <span className="stock-chart-group-total">{groupTotal}</span>
              </div>
              {loc.rows.map((row) => (
                <div key={row.variant} className="stock-chart-row" data-variant={row.variant}>
                  <span className="stock-chart-label">{variantLabel(row.variant)}</span>
                  <div className="stock-chart-track" role="img" aria-label={barAriaLabel(loc.location.name, row)}>
                    {row.filled > 0 && (
                      <span
                        className="stock-chart-seg"
                        data-segment="filled"
                        data-count={row.filled}
                        style={{ width: widthPct(row.filled, carMax) }}
                        title={format(chartCopy.segmentPresent, { count: row.filled })}
                      />
                    )}
                    {row.missing > 0 && (
                      <span
                        className="stock-chart-seg"
                        data-segment="missing"
                        data-count={row.missing}
                        style={{ width: widthPct(row.missing, carMax) }}
                        title={format(chartCopy.segmentMissing, { count: row.missing })}
                      />
                    )}
                    {row.excess > 0 && (
                      <span
                        className="stock-chart-seg"
                        data-segment="excess"
                        data-count={row.excess}
                        style={{ width: widthPct(row.excess, carMax) }}
                        title={format(chartCopy.segmentExcess, { count: row.excess })}
                      />
                    )}
                  </div>
                  <span className="stock-chart-value" data-tone={rowTone(row)}>
                    {rowValue(row)}
                  </span>
                </div>
              ))}
            </div>
          )
        })}
      </div>

      {!evaluation.hasGoals && <p className="stock-chart-hint">{stockCopy.noGoalsHint}</p>}
    </section>
  )
}
