import { loadTransportSettings } from '../api/transport'
import Page from '../components/Page'
import { content } from '../content'
import TransportDocumentForm from '../transportDocument/TransportDocumentForm'
import '../transportDocument/transportDocument.css'
import { useResource } from '../useResource'

export default function TransportDocumentPage() {
  const resource = useResource(loadTransportSettings)
  return (
    <Page title={content.transport.title} onRefresh={resource.reload}>
      {resource.error ? (
        <div className="td">
          <div className="ui-problems" role="alert">
            <p style={{ margin: 0 }}>{content.transport.loadError}</p>
          </div>
        </div>
      ) : (
        resource.data && <TransportDocumentForm settings={resource.data} />
      )}
    </Page>
  )
}
