import { TriangleAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { content, format } from '../content'
import type { VehicleStock } from '../material/stock'
import StockBars from './StockBars'

const copy = content.material.stockView

export const plural = (count: number, one: string, many: string) => (count === 1 ? one : format(many, { count }))

// One vehicle with what is on it against its target; the whole card leads to `to`.
export default function VehicleCard({ vehicle, to }: { vehicle: VehicleStock; to: string }) {
  const { location, categories, missing, hasGoals } = vehicle
  // Unusable items belong in the workshop, where they wait for a check; only on a vehicle are they a danger.
  const unusable = location.isDefault ? 0 : vehicle.unusable
  const tone = unusable > 0 || missing > 0 ? 'danger' : hasGoals ? 'ok' : 'muted'
  const pillTone = missing > 0 ? 'danger' : hasGoals ? 'ok' : 'muted'
  const status = missing > 0 ? plural(missing, copy.missingOne, copy.missingMany) : hasGoals ? copy.complete : copy.noGoal
  return (
    <section className="ui-card vehicle-card" aria-label={location.name} data-tone={tone}>
      {unusable > 0 && (
        <p className="vehicle-warning">
          <TriangleAlert aria-hidden="true" />
          {format(copy.unusableWarning, { count: unusable })}
        </p>
      )}
      <div className="vehicle-card-head">
        <Link to={to} className="vehicle-card-link">
          <h2>{location.name}</h2>
        </Link>
        <span className="ui-pill" data-tone={pillTone}>
          {status}
        </span>
      </div>
      {categories.map(({ category, stock }) => (
        <div key={category.id} className="vehicle-category">
          <h3>{category.name}</h3>
          <StockBars stock={stock} />
        </div>
      ))}
    </section>
  )
}
