import { AppButton } from '../components/ui'
import { List } from '@/components/ui/list'
import { Segment, SegmentButton } from '@/components/ui/segment'
import { useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { listCategories, listItems, listLocations, listStockGoals } from '../api/material'
import ItemRow from '../components/ItemRow'
import LocationFilter from '../components/LocationFilter'
import Loaded from '../components/Loaded'
import Page from '../components/Page'
import StockEvaluation from '../components/StockEvaluation'
import { content } from '../content'
import { inLocation, locationName } from '../material/locations'
import { hasStock } from '../material/stock'
import { paths } from '../routes'
import { useSession } from '../session'
import { useResource } from '../useResource'

const load = async () => {
  const [categories, items, locations, stockGoals] = await Promise.all([
    listCategories(),
    listItems(),
    listLocations(),
    listStockGoals(),
  ])
  return { categories, items, locations, stockGoals }
}

export default function CategoryPage() {
  const { categoryId = '' } = useParams()
  const { search } = useLocation()
  const navigate = useNavigate()
  const { can } = useSession()
  const view: 'items' | 'stock' = new URLSearchParams(search).get('ansicht') === 'bestand' ? 'stock' : 'items'
  const setView = (next: 'items' | 'stock') =>
    navigate(next === 'stock' ? paths.categoryStock(categoryId) : paths.category(categoryId), { replace: true })
  const [showRetired, setShowRetired] = useState(false)
  const [location, setLocation] = useState<string | null>(null)
  const resource = useResource(load)
  const category = resource.data?.categories.find((c) => c.id === categoryId)
  const copy = content.material.category
  return (
    <Page title={category?.name ?? copy.fallbackTitle} back={paths.materialStock} onRefresh={resource.reload}>
      <Loaded resource={resource}>
        {({ items, locations, stockGoals }) => {
          const categoryItems = items.filter((i) => i.categoryId === categoryId)
          const categoryGoals = stockGoals.filter((g) => g.categoryId === categoryId)
          const variants = category?.variants ?? []
          const hasStockView = hasStock(category, stockGoals)
          const activeView = hasStockView ? view : 'items'
          const shown = inLocation(
            categoryItems.filter((i) => showRetired || i.status !== 'retired'),
            location,
          )
          return (
            <>
              {hasStockView && (
                <Segment value={activeView}>
                  <SegmentButton value="items" onClick={() => setView('items')}>
                    {copy.views.items}
                  </SegmentButton>
                  <SegmentButton value="stock" onClick={() => setView('stock')}>
                    {copy.views.stock}
                  </SegmentButton>
                </Segment>
              )}
              {activeView === 'stock' ? (
                <StockEvaluation
                  categoryId={categoryId}
                  categoryName={category?.name ?? copy.fallbackTitle}
                  items={categoryItems}
                  locations={locations}
                  variants={variants}
                  goals={categoryGoals}
                  canManage={can(categoryId, 'manage')}
                  onGoalsChanged={resource.reload}
                />
              ) : (
                <>
                  <div className="ui-actionrow">
                    <AppButton color="medium" fill="outline" size="small" onClick={() => setShowRetired((v) => !v)}>
                      {showRetired ? copy.hideRetired : copy.showRetired}
                    </AppButton>
                    {can(categoryId, 'manage') && (
                      <AppButton color="medium" fill="outline" size="small" routerLink={paths.manageCategory(categoryId)}>
                        {copy.manage}
                      </AppButton>
                    )}
                  </div>
                  <LocationFilter locations={locations} value={location} onChange={setLocation} />
                  {location !== null && shown.length === 0 && <p className="ui-empty">{copy.emptyAtLocation}</p>}
                  <List>
                    {shown.map((i) => (
                      <ItemRow key={i.id} item={i} locationName={locationName(locations, i.locationId)} />
                    ))}
                  </List>
                </>
              )}
            </>
          )
        }}
      </Loaded>
    </Page>
  )
}
