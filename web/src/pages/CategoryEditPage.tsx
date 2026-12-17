import { X } from 'lucide-react'
import { useState } from 'react'
import { List, ListHeader } from '@/components/ui/list'
import { useNavigate, useParams } from 'react-router-dom'
import { createCategory, deleteCategory, updateCategory } from '../api/admin'
import { AdminRefusedError } from '../api/errors'
import { listCategories, type Category } from '../api/material'
import { Field } from '../components/Field'
import Loaded from '../components/Loaded'
import Page from '../components/Page'
import { requiredMessage, showFirstInvalid } from '../components/required'
import { useDialogs } from '../components/useDialogs'
import { ActionBar, AppButton, BlockButton, ErrorText, Hint, NoAccess } from '../components/ui'
import { content, format } from '../content'
import { paths } from '../routes'
import { useSession } from '../session'
import { useBusy } from '../useBusy'
import { useResource } from '../useResource'

const copy = content.admin.categories
const common = content.site.common

// Why a variant name cannot be saved: empty, or the same as an earlier one (ignoring case, as the server does).
function variantErrors(names: string[]): (string | undefined)[] {
  const seen = new Set<string>()
  return names.map((raw) => {
    const name = raw.trim().toLowerCase()
    if (!name) return requiredMessage
    if (seen.has(name)) return copy.variantDuplicate
    seen.add(name)
    return undefined
  })
}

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
  const [variants, setVariants] = useState<string[]>(category?.variants ?? [])
  const [tried, setTried] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { busy, once } = useBusy()

  const save = () =>
    once(async () => {
      const errors = variantErrors(variants)
      if (!name.trim() || errors.some(Boolean)) {
        setTried(true)
        showFirstInvalid()
        return
      }
      const next = variants.map((v) => v.trim())
      const removed = (category?.variants ?? []).filter((v) => !next.includes(v))
      if (
        removed.length > 0 &&
        !(await confirm({
          message: format(copy.removeVariantsConfirm, {
            name: category!.name,
            variants: removed.join(', '),
          }),
          confirmText: copy.removeVariantsConfirmText,
          destructive: true,
        }))
      ) {
        return
      }
      setError(null)
      const input = {
        name: name.trim(),
        maxServiceLifeYears: Number(years) || undefined,
        variants: next,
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
      </List>
      {variants.length > 0 && (
        <List>
          <ListHeader>{copy.variantsHeader}</ListHeader>
          {variants.map((variant, index) => {
            const number = String(index + 1)
            return (
              <Field
                // Rows are only added at the end or removed, and the index is the label, so it is a fair key.
                key={index}
                label={format(copy.variantLabel, { number })}
                value={variant}
                onChange={(value) => setVariants(variants.map((v, i) => (i === index ? value : v)))}
                required
                error={tried ? variantErrors(variants)[index] : undefined}
                end={
                  <button
                    type="button"
                    className="grid size-11 shrink-0 place-items-center text-muted-foreground active:opacity-50"
                    aria-label={format(copy.variantRemoveAria, { number })}
                    onClick={() => setVariants(variants.filter((_, i) => i !== index))}
                  >
                    <X className="size-[18px]" aria-hidden="true" />
                  </button>
                }
              />
            )
          })}
        </List>
      )}
      <AppButton fill="clear" onClick={() => setVariants([...variants, ''])}>
        {copy.variantAdd}
      </AppButton>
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
