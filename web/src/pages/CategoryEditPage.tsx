import { useState } from 'react'
import { List } from '@/components/ui/list'
import { useNavigate, useParams } from 'react-router-dom'
import { createCategory, deleteCategory, updateCategory } from '../api/admin'
import { AdminRefusedError } from '../api/errors'
import { listCategories, type Category } from '../api/material'
import { CheckboxField, Field } from '../components/Field'
import Loaded from '../components/Loaded'
import Page from '../components/Page'
import { requiredMessage, showFirstInvalid } from '../components/required'
import { useDialogs } from '../components/useDialogs'
import { ActionBar, BlockButton, ErrorText, Hint, NoAccess } from '../components/ui'
import { content, format } from '../content'
import { MASK_VARIANTS } from '../material/variants'
import { paths } from '../routes'
import { useSession } from '../session'
import { useBusy } from '../useBusy'
import { useResource } from '../useResource'

const copy = content.admin.categories
const common = content.site.common
// Enabling the toggle turns on all Dräger FPS 7000 mount variants (either 5-Punkt or 2-Punkt per item).
const allVariants = [...MASK_VARIANTS]

// One page for a new category (no id) and for an existing one.
export default function CategoryEditPage() {
  const { categoryId } = useParams()
  const { holds } = useSession()
  const resource = useResource(listCategories)
  return (
    <Page title={categoryId ? copy.editTitle : copy.newTitle} back={paths.adminCategories}>
      {!holds('categories') ? (
        <NoAccess />
      ) : (
        <Loaded resource={resource}>
          {(categories) => {
            const category = categories.find((c) => c.id === categoryId)
            if (categoryId && !category) return <p>{copy.notFound}</p>
            return <CategoryForm key={category?.id ?? 'new'} category={category} />
          }}
        </Loaded>
      )}
    </Page>
  )
}

function CategoryForm({ category }: { category?: Category }) {
  const navigate = useNavigate()
  const { confirm } = useDialogs()
  const [name, setName] = useState(category?.name ?? '')
  const [years, setYears] = useState(category?.maxServiceLifeYears ? String(category.maxServiceLifeYears) : '')
  const [hasVariants, setHasVariants] = useState((category?.variants?.length ?? 0) > 0)
  const [tried, setTried] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { busy, once } = useBusy()

  const save = () =>
    once(async () => {
      if (!name.trim()) {
        setTried(true)
        showFirstInvalid()
        return
      }
      if (
        (category?.variants?.length ?? 0) > 0 &&
        !hasVariants &&
        !(await confirm({
          message: format(copy.disableVariantsConfirm, { name: category!.name }),
          confirmText: copy.disableVariantsConfirmText,
          destructive: true,
        }))
      ) {
        return
      }
      setError(null)
      const input = {
        name: name.trim(),
        maxServiceLifeYears: Number(years) || undefined,
        ...(hasVariants && { variants: allVariants }),
      }
      try {
        if (category) await updateCategory(category.id, input)
        else await createCategory(input)
        navigate(paths.adminCategories)
      } catch {
        setError(common.errors.saveFailed)
      }
    })

  const remove = async () => {
    if (!category || !(await confirm({ message: format(common.dialogs.deleteConfirm, { name: category.name }), confirmText: common.actions.delete, destructive: true }))) return
    setError(null)
    try {
      await deleteCategory(category.id)
      navigate(paths.adminCategories)
    } catch (err) {
      setError(err instanceof AdminRefusedError ? copy.notEmptyError : common.errors.deleteFailed)
    }
  }

  return (
    <>
      <List>
        <Field label={copy.nameLabel} value={name} onChange={setName} required error={tried && !name.trim() ? requiredMessage : undefined} />
        <Field label={copy.serviceLifeLabel} type="number" inputMode="numeric" value={years} onChange={setYears} />
        <CheckboxField label={copy.variantsToggleLabel} checked={hasVariants} onChange={setHasVariants} />
      </List>
      <Hint>{copy.variantsHint}</Hint>
      <ErrorText>{error}</ErrorText>
      <ActionBar>
        <BlockButton disabled={busy} onClick={save}>
          {category ? common.actions.save : copy.createSubmit}
        </BlockButton>
        {category && (
          <BlockButton color="danger" fill="clear" onClick={remove}>
            {copy.deleteButton}
          </BlockButton>
        )}
      </ActionBar>
    </>
  )
}
