import { createUseKind, deleteUseKind, listUseKinds, saveUseKindOrder, updateUseKind } from '../api/material'
import Loaded from '../components/Loaded'
import OrderedNames from '../components/OrderedNames'
import Page from '../components/Page'
import { NoAccess } from '../components/ui'
import { content } from '../content'
import { paths } from '../routes'
import { useSession } from '../session'
import { useResource } from '../useResource'

const copy = content.material.manage
const api = { create: createUseKind, update: updateUseKind, remove: deleteUseKind, saveOrder: saveUseKindOrder }

// What a use can be for. The kinds hold for every category, so managing any one is enough.
export default function AdminUseKindsPage() {
  const { canAnywhere } = useSession()
  const resource = useResource(listUseKinds)
  return (
    <Page title={copy.useKindsTitle} back={paths.admin} onRefresh={resource.reload}>
      <Loaded resource={resource}>
        {(entries) => (canAnywhere('manage') ? <OrderedNames entries={entries} copy={copy.useKindForm} api={api} onChange={resource.reload} /> : <NoAccess />)}
      </Loaded>
    </Page>
  )
}
