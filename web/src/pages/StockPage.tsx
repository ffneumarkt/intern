import { List, ListHeader, Row, RowLabel } from '@/components/ui/list'
import { TriangleAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import Loaded from '../components/Loaded'
import MaterialViews, { loadMaterial } from '../components/MaterialViews'
import Page from '../components/Page'
import ScanAction from '../components/ScanAction'
import StockBars from '../components/StockBars'
import { AppButton, BlockButton, Card, Hint } from '../components/ui'
import { content, format } from '../content'
import { stockByLocation, type VehicleStock } from '../material/stock'
import { paths } from '../routes'
import { useSession } from '../session'
import { useResource } from '../useResource'

const copy = content.material.stockView

const plural = (count: number, one: string, many: string) => (count === 1 ? one : format(many, { count }))

// Bestand: per vehicle whether it is complete, what is missing and whether an unusable item is on it.
export default function StockPage() {
  const resource = useResource(loadMaterial)
  const { canAnywhere, levelsLoaded } = useSession()
  // Members who only record uses come here first: recording a use is their main task.
  const recordsOnly = levelsLoaded && !canAnywhere('check')
  return (
    <Page title={copy.title} onRefresh={resource.reload} titleAction={(resource.data?.categories.length ?? 0) > 0 ? <ScanAction /> : undefined}>
      <MaterialViews active="stock" data={resource.data} />
      <Loaded resource={resource}>
        {({ categories, items, locations, stockGoals }) => {
          if (categories.length === 0) return <p className="ui-empty">{content.material.dueList.noCategories}</p>
          const { vehicles, unplaced } = stockByLocation(categories, items, locations, stockGoals)
          return (
            <>
              {recordsOnly && (
                <Card>
                  <Hint>{copy.recordUseHint}</Hint>
                  <BlockButton routerLink={paths.recordUse}>{copy.recordUse}</BlockButton>
                </Card>
              )}
              {vehicles.length === 0 && (
                <div className="ui-empty">
                  <p>{copy.empty}</p>
                  {canAnywhere('manage') && (
                    <AppButton color="medium" fill="outline" size="small" routerLink={paths.manage}>
                      {copy.manage}
                    </AppButton>
                  )}
                </div>
              )}
              {vehicles.map((v) => (
                <VehicleCard key={v.location.id} vehicle={v} />
              ))}
              {unplaced > 0 && (
                <section className="ui-card vehicle-card" aria-label={copy.noLocationTitle}>
                  <div className="vehicle-card-head">
                    <h2>{copy.noLocationTitle}</h2>
                  </div>
                  <p>{plural(unplaced, copy.noLocationOne, copy.noLocationMany)}</p>
                </section>
              )}
              <List>
                <ListHeader>{copy.categoriesHeading}</ListHeader>
                {categories.map((c) => (
                  <Row key={c.id} to={paths.category(c.id)} detail>
                    <RowLabel>{c.name}</RowLabel>
                  </Row>
                ))}
              </List>
            </>
          )
        }}
      </Loaded>
    </Page>
  )
}

function VehicleCard({ vehicle }: { vehicle: VehicleStock }) {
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
        <Link to={paths.vehicleStock(location.id)} className="vehicle-card-link">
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
