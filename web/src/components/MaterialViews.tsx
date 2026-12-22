import { useNavigate } from 'react-router-dom'
import { Segment, SegmentButton } from '@/components/ui/segment'
import { listCategories, listItems, listLocations, listStockGoals, type Category, type Item, type Location, type StockGoal } from '../api/material'
import { content, format } from '../content'
import { stockByLocation } from '../material/stock'
import { paths } from '../routes'
import { useSession } from '../session'

export type MaterialView = 'due' | 'timeline' | 'stock'

export interface MaterialData {
  categories: Category[]
  items: Item[]
  locations: Location[]
  stockGoals: StockGoal[]
}

// What every material view loads: the counts of the switcher need all of it.
export async function loadMaterial(): Promise<MaterialData> {
  const [categories, items, locations, stockGoals] = await Promise.all([listCategories(), listItems(), listLocations(), listStockGoals()])
  return { categories, items, locations, stockGoals }
}

// Overdue and due-today items, the ones Fällig asks to handle now.
export const dueNowCount = (items: Item[]) =>
  items.filter((i) => i.status !== 'retired' && ['overdue', 'dueToday', 'care', 'toCheck'].includes(i.dueState)).length

// Everything Bestand asks to put right: items missing to the goals, and unusable ones that are still on a vehicle.
export const stockProblemCount = ({ categories, items, locations, stockGoals }: MaterialData) =>
  stockByLocation(categories, items, locations, stockGoals).vehicles.reduce((n, v) => n + v.missing + (v.location.isDefault ? 0 : v.unusable), 0)

const copy = content.material.views
const targets: Record<MaterialView, string> = { due: paths.materialDue, timeline: paths.materialTimeline, stock: paths.materialStock }

// The switch between Fällig, Zeitplan and Bestand, sticky under the navigation bar. Zeitplan is for
// planning checks, so members who only record uses do not get it. Counts appear once the data is loaded.
export default function MaterialViews({ active, data }: { active: MaterialView; data?: MaterialData }) {
  const navigate = useNavigate()
  const { canAnywhere } = useSession()
  const views = (['due', 'timeline', 'stock'] as const).filter((view) => view !== 'timeline' || canAnywhere('check'))
  const counts: Partial<Record<MaterialView, number>> = data ? { due: dueNowCount(data.items), stock: stockProblemCount(data) } : {}
  return (
    <div className="material-views">
      <Segment value={active} aria-label={copy.ariaLabel}>
        {views.map((view) => {
          const count = counts[view]
          return (
            <SegmentButton
              key={view}
              value={view}
              data-count={count ? String(count) : undefined}
              aria-label={count ? format(copy.withCount, { name: copy[view], count }) : undefined}
              onClick={() => view !== active && navigate(targets[view], { replace: true })}
            >
              {copy[view]}
            </SegmentButton>
          )
        })}
      </Segment>
    </div>
  )
}
