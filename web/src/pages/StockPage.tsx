import { List, ListHeader, Row, RowLabel } from '@/components/ui/list'
import Loaded from '../components/Loaded'
import MaterialViews, { loadMaterial } from '../components/MaterialViews'
import Page from '../components/Page'
import ScanAction from '../components/ScanAction'
import VehicleCard, { plural } from '../components/VehicleCard'
import { AppButton, BlockButton, Card } from '../components/ui'
import { content } from '../content'
import { stockByLocation } from '../material/stock'
import { paths } from '../routes'
import { useSession } from '../session'
import { useResource } from '../useResource'

const copy = content.material.stockView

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
                <VehicleCard key={v.location.id} vehicle={v} to={paths.vehicleStock(v.location.id)} />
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
