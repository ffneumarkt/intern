import { createLocation, deleteLocation, listLocations, saveLocationOrder, updateLocation } from '../api/material'
import Loaded from '../components/Loaded'
import OrderedNames from '../components/OrderedNames'
import Page from '../components/Page'
import { NoAccess } from '../components/ui'
import { content } from '../content'
import { paths } from '../routes'
import { useSession } from '../session'
import { useResource } from '../useResource'

const copy = content.material.manage
const api = { create: createLocation, update: updateLocation, remove: deleteLocation, saveOrder: saveLocationOrder }

// The workshop and the vehicles. They belong to no category, so managing any one is enough.
export default function AdminLocationsPage() {
  const { canAnywhere } = useSession()
  const resource = useResource(listLocations)
  return (
    <Page title={copy.locationsTitle} back={paths.admin} onRefresh={resource.reload}>
      <Loaded resource={resource}>
        {(entries) => (canAnywhere('manage') ? <OrderedNames entries={entries} copy={copy.locationForm} api={api} onChange={resource.reload} /> : <NoAccess />)}
      </Loaded>
    </Page>
  )
}
