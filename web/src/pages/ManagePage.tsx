import { Plus } from 'lucide-react'
import { List, ListHeader, Row, RowLabel } from '@/components/ui/list'
import { Segment, SegmentButton } from '@/components/ui/segment'
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { LocationInUseError, LocationNameTakenError } from '../api/errors'
import {
  createLocation,
  deleteLocation,
  listCategories,
  listCheckTypes,
  listItems,
  listLocations,
  updateLocation,
  type CheckType,
  type Item,
  type Location,
} from '../api/material'
import { Field, SelectField } from '../components/Field'
import { showFirstInvalid, requiredMessage } from '../components/required'
import Loaded from '../components/Loaded'
import Page from '../components/Page'
import { useDialogs } from '../components/useDialogs'
import { content, format } from '../content'
import { manageTabParam, paths, type ManageTab } from '../routes'
import { useSession } from '../session'
import { useBusy } from '../useBusy'
import { useResource } from '../useResource'
import { ActionBar, BlockButton, ErrorText, NoAccess } from '../components/ui'

const copy = content.material.manage
const common = content.site.common

const load = async () => {
  const [categories, items, checkTypes, locations] = await Promise.all([listCategories(), listItems(), listCheckTypes(), listLocations()])
  return { categories, items, checkTypes, locations }
}

export default function ManagePage() {
  const { can } = useSession()
  const navigate = useNavigate()
  // Category and tab live in the address, so coming back from an edit page lands on the same list.
  const query = new URLSearchParams(useLocation().search)
  const preset = query.get('kategorie')
  const tab = (Object.keys(manageTabParam) as ManageTab[]).find((t) => manageTabParam[t] === query.get('tab')) ?? 'items'
  const resource = useResource(load)
  return (
    <Page title={copy.title} back={paths.dueList} onRefresh={resource.reload}>
      <Loaded resource={resource}>
        {({ categories, items, checkTypes, locations }) => {
          const manageable = categories.filter((c) => can(c.id, 'manage'))
          if (manageable.length === 0) return <NoAccess />
          const categoryId = manageable.find((c) => c.id === preset)?.id ?? manageable[0].id
          const types = checkTypes.filter((t) => t.categoryId === categoryId)
          const show = (category: string, next: ManageTab) => navigate(paths.manageCategory(category, next), { replace: true })
          return (
            <>
              {/* The locations belong to no category. */}
              {tab !== 'locations' && (
                <List>
                  <SelectField label={copy.categoryLabel} value={categoryId} onChange={(id) => show(id, tab)}>
                    {manageable.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </SelectField>
                </List>
              )}
              <Segment value={tab}>
                <SegmentButton value="items" onClick={() => show(categoryId, 'items')}>
                  {copy.tabs.items}
                </SegmentButton>
                <SegmentButton value="checkTypes" onClick={() => show(categoryId, 'checkTypes')}>
                  {copy.tabs.checkTypes}
                </SegmentButton>
                <SegmentButton value="locations" onClick={() => show(categoryId, 'locations')}>
                  {copy.tabs.locations}
                </SegmentButton>
              </Segment>
              {tab === 'items' ? (
                <ItemsTab categoryId={categoryId} items={items.filter((i) => i.categoryId === categoryId)} />
              ) : tab === 'checkTypes' ? (
                <CheckTypesTab categoryId={categoryId} checkTypes={types} />
              ) : (
                <LocationsTab locations={locations} onChange={resource.reload} />
              )}
            </>
          )
        }}
      </Loaded>
    </Page>
  )
}

// A list; a click opens the edit page, the button the page for a new entry.
function ItemsTab({ categoryId, items }: { categoryId: string; items: Item[] }) {
  return (
    <>
      <List>
        {items.map((i) => (
          <Row key={i.id} to={paths.itemEdit(i.id)}>
            <RowLabel>{i.name}</RowLabel>
          </Row>
        ))}
      </List>
      <ActionBar>
        <BlockButton routerLink={paths.itemNew(categoryId)}>
          <Plus aria-hidden="true" />
          {copy.newItem}
        </BlockButton>
      </ActionBar>
    </>
  )
}

function CheckTypesTab({ categoryId, checkTypes }: { categoryId: string; checkTypes: CheckType[] }) {
  const describe = (t: CheckType) =>
    [
      t.isDefault && copy.defaultBadge,
      t.intervalMonths && format(copy.everyMonths, { months: t.intervalMonths }),
      t.afterUse && copy.afterUse,
      t.alsoSatisfies.length > 0 &&
        format(copy.alsoSatisfies, { names: t.alsoSatisfies.map((id) => checkTypes.find((c) => c.id === id)?.name).join(', ') }),
    ]
      .filter(Boolean)
      .join(' · ')

  return (
    <>
      <List>
        {checkTypes.map((t) => (
          <Row key={t.id} to={paths.checkTypeEdit(t.id)} detail={false}>
            <RowLabel>
              {t.name}
              <p>{describe(t)}</p>
            </RowLabel>
          </Row>
        ))}
      </List>
      <ActionBar>
        <BlockButton routerLink={paths.checkTypeNew(categoryId)}>
          <Plus aria-hidden="true" />
          {copy.newCheckType}
        </BlockButton>
      </ActionBar>
    </>
  )
}

function LocationsTab({ locations, onChange }: { locations: Location[]; onChange(): void }) {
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
