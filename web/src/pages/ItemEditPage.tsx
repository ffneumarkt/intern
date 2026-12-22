import { useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { ItemHasHistoryError, ItemPartlySavedError } from '../api/errors'
import { createItem, deleteItem, listCategories, listCheckTypes, listHistory, listItems, listLocations, moveItem, updateItem, type Item, type ItemInput } from '../api/material'
import ItemForm from '../components/ItemForm'
import Loaded from '../components/Loaded'
import Page from '../components/Page'
import { useDialogs } from '../components/useDialogs'
import { content, format } from '../content'
import { paths } from '../routes'
import { useSession } from '../session'
import { useResource } from '../useResource'
import { BlockButton, ErrorText, Hint, NoAccess } from '../components/ui'

const copy = content.material.itemForm
const common = content.site.common
const historyNotice = copy.hasHistoryNotice

// One page for a new item (no id, the category in the address) and for an existing one.
export default function ItemEditPage() {
  const { itemId = '' } = useParams()
  const presetCategory = new URLSearchParams(useLocation().search).get('kategorie') ?? ''
  const { can } = useSession()
  const navigate = useNavigate()
  const resource = useResource(async () => {
    const [categories, items, history, locations, checkTypes] = await Promise.all([
      listCategories(),
      listItems(),
      itemId ? listHistory(itemId) : Promise.resolve([]),
      listLocations(),
      listCheckTypes(),
    ])
    return { categories, items, locations, checkTypes, hasHistory: history.length > 0 }
  })
  const [error, setError] = useState<string | null>(null)
  // A new item was saved but not all of its first checks; the form starts over so a retry cannot duplicate it.
  const [partlySaved, setPartlySaved] = useState(false)
  const [formKey, setFormKey] = useState(0)
  const { confirm } = useDialogs()

  const remove = async (item: Item) => {
    if (!(await confirm({ message: format(common.dialogs.deleteConfirm, { name: item.name }), confirmText: common.actions.delete, destructive: true }))) return
    setError(null)
    try {
      await deleteItem(item.id)
      navigate(paths.category(item.categoryId))
    } catch (err) {
      setError(err instanceof ItemHasHistoryError ? historyNotice : common.errors.deleteFailed)
    }
  }

  return (
    <Page
      title={itemId ? copy.editTitle : copy.newTitle}
      back={itemId ? paths.item(itemId) : paths.manageCategory(presetCategory)}
    >
      <Loaded resource={resource}>
        {({ categories, items, locations, checkTypes, hasHistory }) => {
          const item = items.find((i) => i.id === itemId)
          if (!itemId) {
            if (!presetCategory) return <NoAccess>{copy.noCategory}</NoAccess>
            if (!can(presetCategory, 'manage')) return <NoAccess />
            const category = categories.find((c) => c.id === presetCategory)
            const save = async (input: Omit<ItemInput, 'categoryId'>, lastChecked: Record<string, string>) => {
              setPartlySaved(false)
              try {
                const id = await createItem({ ...input, categoryId: presetCategory }, lastChecked)
                setFormKey((key) => key + 1)
                navigate(paths.item(id))
              } catch (err) {
                if (!(err instanceof ItemPartlySavedError)) throw err
                setFormKey((key) => key + 1)
                setPartlySaved(true)
              }
            }
            return (
              <>
                {partlySaved && <Hint>{copy.partlySavedHint}</Hint>}
                <ItemForm
                  key={formKey}
                  variants={category?.variants}
                  locations={locations}
                  checkTypes={checkTypes.filter((t) => t.categoryId === presetCategory)}
                  submitLabel={copy.createSubmit}
                  onSave={save}
                />
              </>
            )
          }
          if (!item || !can(item.categoryId, 'manage')) return <NoAccess />
          const category = categories.find((c) => c.id === item.categoryId)
          return (
            <>
              <ItemForm
                key={JSON.stringify(item)}
                item={item}
                variants={category?.variants}
                locations={locations}
                submitLabel={common.actions.save}
                onSave={async (input) => {
                  // A new Standort is a move, so it shows in the history; it goes first, so a failed move saves nothing.
                  if (input.locationId && input.locationId !== item.locationId) await moveItem(item.id, input.locationId)
                  await updateItem(item.id, input)
                  navigate(paths.item(item.id))
                }}
              />
              {error && <ErrorText>{error}</ErrorText>}
              {hasHistory ? (
                !error && <p>{historyNotice}</p>
              ) : (
                <BlockButton color="danger" fill="clear" onClick={() => remove(item)}>
                  {copy.deleteButton}
                </BlockButton>
              )}
            </>
          )
        }}
      </Loaded>
    </Page>
  )
}
