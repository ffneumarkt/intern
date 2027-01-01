import { AppButton, BlockButton } from '../components/ui'
import { List } from '@/components/ui/list'
import { Segment, SegmentButton } from '@/components/ui/segment'
import { useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { listCategories, listCheckTypes, listItems, listLocations, listStockGoals } from '../api/material'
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
  const [categories, items, locations, stockGoals, checkTypes] = await Promise.all([
    listCategories(),
    listItems(),
    listLocations(),
    listStockGoals(),
    listCheckTypes(),
  ])
  return { categories, items, locations, stockGoals, checkTypes }
}

export default function CategoryPage() {
  const { categoryId = '' } = useParams()
  const { search } = useLocation()
  const navigate = useNavigate()
  const view: 'items' | 'stock' = new URLSearchParams(search).get('ansicht') === 'bestand' ? 'stock' : 'items'
  const setView = (next: 'items' | 'stock') =>
    navigate(next === 'stock' ? paths.categoryStock(categoryId) : paths.category(categoryId), { replace: true })
  const [showRetired, setShowRetired] = useState(false)
  const [location, setLocation] = useState<string | null>(null)
  const resource = useResource(load)
  const { can } = useSession()
  const category = resource.data?.categories.find((c) => c.id === categoryId)
  const copy = content.material.category
  return (
    <Page title={category?.name ?? copy.fallbackTitle} back={paths.materialStock} onRefresh={resource.reload}>
      <Loaded resource={resource}>
        {({ items, locations, stockGoals, checkTypes }) => {
          const categoryItems = items.filter((i) => i.categoryId === categoryId)
          const categoryGoals = stockGoals.filter((g) => g.categoryId === categoryId)
          const variants = category?.variants ?? []
          const hasStockView = hasStock(category, stockGoals)
          const activeView = hasStockView ? view : 'items'
          const shown = inLocation(
            categoryItems.filter((i) => showRetired || i.status !== 'retired'),
            location,
          )
          const bulk = can(categoryId, 'check') && checkTypes.some((t) => t.categoryId === categoryId && t.procedure === 'bulk')
          return (
            <>
              {bulk && (
                <BlockButton color="check" routerLink={paths.bulkCheck(categoryId)}>
                  {content.material.bulkCheck.title}
                </BlockButton>
              )}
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
                  categoryName={category?.name ?? copy.fallbackTitle}
                  items={categoryItems}
                  locations={locations}
                  variants={variants}
                  goals={categoryGoals}
                />
              ) : (
                <>
                  <div className="ui-actionrow">
                    <AppButton color="medium" fill="outline" size="small" onClick={() => setShowRetired((v) => !v)}>
                      {showRetired ? copy.hideRetired : copy.showRetired}
                    </AppButton>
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
