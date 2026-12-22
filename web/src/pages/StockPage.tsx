import Loaded from '../components/Loaded'
import MaterialViews, { loadMaterial } from '../components/MaterialViews'
import Page from '../components/Page'
import ScanAction from '../components/ScanAction'
import { content } from '../content'
import { useResource } from '../useResource'

const copy = content.material.stockView

// Bestand: the stock of every vehicle (filled in by the stock view task).
export default function StockPage() {
  const resource = useResource(loadMaterial)
  return (
    <Page title={copy.title} onRefresh={resource.reload} titleAction={(resource.data?.categories.length ?? 0) > 0 ? <ScanAction /> : undefined}>
      <MaterialViews active="stock" data={resource.data} />
      <Loaded resource={resource}>{() => null}</Loaded>
    </Page>
  )
}
