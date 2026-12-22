import { Plus } from 'lucide-react'
import { List, ListHeader, Row, RowLabel } from '@/components/ui/list'
import { useState } from 'react'
import { LocationInUseError, LocationNameTakenError } from '../api/errors'
import { createLocation, deleteLocation, listLocations, updateLocation, type Location } from '../api/material'
import { Field } from '../components/Field'
import Loaded from '../components/Loaded'
import Page from '../components/Page'
import { requiredMessage, showFirstInvalid } from '../components/required'
import { ActionBar, BlockButton, ErrorText, NoAccess } from '../components/ui'
import { useDialogs } from '../components/useDialogs'
import { content, format } from '../content'
import { paths } from '../routes'
import { useSession } from '../session'
import { useBusy } from '../useBusy'
import { useResource } from '../useResource'

const copy = content.material.manage
const common = content.site.common

// The workshop and the vehicles. They belong to no category, so managing any one is enough.
export default function AdminLocationsPage() {
  const { canAnywhere } = useSession()
  const resource = useResource(listLocations)
  return (
    <Page title={copy.locationsTitle} back={paths.admin} onRefresh={resource.reload}>
      <Loaded resource={resource}>
        {(locations) => (canAnywhere('manage') ? <LocationList locations={locations} onChange={resource.reload} /> : <NoAccess />)}
      </Loaded>
    </Page>
  )
}

function LocationList({ locations, onChange }: { locations: Location[]; onChange(): void }) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const editing = locations.find((l) => l.id === editingId)

  const done = () => {
    setEditingId(null)
    onChange()
  }

  return (
    <>
      <List>
        {locations.map((l) => (
          <Row key={l.id} detail={false} onClick={() => setEditingId(l.id)}>
            <RowLabel>
              {l.name}
              {l.isDefault && <p>{copy.defaultBadge}</p>}
            </RowLabel>
          </Row>
        ))}
      </List>
      <LocationForm key={editingId ?? 'new'} location={editing} onDone={done} />
    </>
  )
}

function LocationForm({ location, onDone }: { location?: Location; onDone(): void }) {
  const [name, setName] = useState(location?.name ?? '')
  const [error, setError] = useState<string | null>(null)
  const [tried, setTried] = useState(false)
  const { busy, once } = useBusy()
  const { confirm } = useDialogs()
  const locCopy = copy.locationForm

  const save = async () => {
    if (!name.trim()) {
      setTried(true)
      showFirstInvalid()
      return
    }
    setError(null)
    try {
      if (location) await updateLocation(location.id, name.trim())
      else await createLocation(name.trim())
      onDone()
    } catch (err) {
      setError(err instanceof LocationNameTakenError ? locCopy.nameTaken : common.errors.saveFailed)
    }
  }

  const remove = async (target: Location) => {
    if (!(await confirm({ message: format(common.dialogs.deleteConfirm, { name: target.name }), confirmText: common.actions.delete, destructive: true }))) return
    setError(null)
    try {
      await deleteLocation(target.id)
      onDone()
    } catch (err) {
      setError(err instanceof LocationInUseError ? locCopy.inUseError : common.errors.deleteFailed)
    }
  }

  return (
    <>
      <List>
        <ListHeader>{location ? locCopy.editHeader : locCopy.newHeader}</ListHeader>
        <Field label={locCopy.nameLabel} value={name} onChange={setName} required error={tried && !name.trim() ? requiredMessage : undefined} />
      </List>
      <ErrorText>{error}</ErrorText>
      <ActionBar>
        <BlockButton disabled={busy} onClick={() => once(save)}>
          {!location && <Plus aria-hidden="true" />}
          {location ? common.actions.save : locCopy.createSubmit}
        </BlockButton>
        {location && !location.isDefault && (
          <BlockButton color="danger" fill="clear" onClick={() => remove(location)}>
            {locCopy.deleteButton}
          </BlockButton>
        )}
      </ActionBar>
    </>
  )
}
