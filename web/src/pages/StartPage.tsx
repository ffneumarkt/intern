import { Link } from 'react-router-dom'
import { ChevronRight, FileText, Wrench, type LucideIcon } from 'lucide-react'
import Loaded from '../components/Loaded'
import { loadMaterial } from '../components/MaterialViews'
import Page from '../components/Page'
import VehicleCard from '../components/VehicleCard'
import { content } from '../content'
import { stockByLocation } from '../material/stock'
import { paths } from '../routes'
import { useSession } from '../session'
import { useResource } from '../useResource'
import { BlockButton, Hint } from '../components/ui'

function Tile({ to, icon: Icon, title, subtitle }: { to: string; icon: LucideIcon; title: string; subtitle: string }) {
  return (
    <Link to={to} className="tile">
      <span className="tile-body">
        <span className="tile-icon">
          <Icon aria-hidden="true" />
        </span>
        <span className="tile-text">
          <strong>{title}</strong>
          <span>{subtitle}</span>
        </span>
        <ChevronRight className="tile-chevron" aria-hidden="true" />
      </span>
    </Link>
  )
}

export default function StartPage() {
  const { user } = useSession()
  // The vehicles need a login; the tiles work without one and offline.
  const resource = useResource(async () => (user ? await loadMaterial() : null))
  const copy = content.auth.start
  return (
    <Page title={copy.title} onRefresh={user ? resource.reload : undefined}>
      <Tile to={paths.transportDocument} icon={FileText} title={copy.transportTile.title} subtitle={copy.transportTile.subtitle} />
      {user ? (
        <Tile to={paths.dueList} icon={Wrench} title={copy.materialTile.title} subtitle={copy.materialTile.subtitle} />
      ) : (
        <section className="ui-card" aria-label={copy.loginCard.ariaLabel}>
          <h2>{copy.loginCard.heading}</h2>
          <Hint style={{ margin: '6px 0 14px' }}>
            {copy.loginCard.hint}
          </Hint>
          <BlockButton routerLink={paths.login}>
            {copy.loginCard.action}
          </BlockButton>
        </section>
      )}
      {user && (
        <Loaded resource={resource}>
          {(data) =>
            data &&
            stockByLocation(data.categories, data.items, data.locations, data.stockGoals)
              .vehicles.filter((v) => v.hasGoals)
              .map((v) => <VehicleCard key={v.location.id} vehicle={v} to={paths.vehicleStockFromStart(v.location.id)} />)
          }
        </Loaded>
      )}
    </Page>
  )
}
