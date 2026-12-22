import { X } from 'lucide-react'
import { useState } from 'react'
import { List, ListHeader } from '@/components/ui/list'
import { useNavigate, useParams } from 'react-router-dom'
import { createCategory, deleteCategory, updateCategory } from '../api/admin'
import { AdminRefusedError } from '../api/errors'
import { listCategories, type CareStep, type Category } from '../api/material'
import { Field, SelectField } from '../components/Field'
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

// What the server takes for a category that sets nothing (internal/due).
const defaultSoonDays = 14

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

// A care step while it is edited; the days stay text until saving.
interface StepDraft {
  id: string
  kind: CareStep['kind']
  label: string
  done: string
  days: string
}

const draftOf = (s: CareStep): StepDraft => ({ id: s.id, kind: s.kind, label: s.label, done: s.done ?? '', days: s.days ? String(s.days) : '' })

const validDays = (days: string) => /^\d+$/.test(days.trim()) && Number(days) >= 1

// The required texts of a step that are missing, by field.
const stepErrors = (s: StepDraft) => ({
  label: !s.label.trim(),
  done: s.kind === 'action' && !s.done.trim(),
  days: s.kind === 'wait' && !validDays(s.days),
})

const stepOf = (s: StepDraft): CareStep =>
  s.kind === 'action'
    ? { id: s.id, kind: 'action', label: s.label.trim(), done: s.done.trim() }
    : { id: s.id, kind: 'wait', label: s.label.trim(), days: Number(s.days) }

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
  const [soonDays, setSoonDays] = useState(String(category?.dueSoonDays ?? defaultSoonDays))
  const [variants, setVariants] = useState<string[]>(category?.variants ?? [])
  const [steps, setSteps] = useState<StepDraft[]>((category?.careSteps ?? []).map(draftOf))
  const [tried, setTried] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { busy, once } = useBusy()

  const save = () =>
    once(async () => {
      const errors = variantErrors(variants)
      const stepsInvalid = steps.some((s) => Object.values(stepErrors(s)).some(Boolean))
      if (!name.trim() || errors.some(Boolean) || stepsInvalid) {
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
        dueSoonDays: Number(soonDays) || undefined,
        variants: next,
        careSteps: steps.map(stepOf),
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
        <Field label={copy.soonDaysLabel} type="number" inputMode="numeric" value={soonDays} onChange={setSoonDays} />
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
      <CareStepsEditor steps={steps} onChange={setSteps} tried={tried} />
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

// The steps an item goes through after a use, in order: each is something to do or a wait.
function CareStepsEditor({ steps, onChange, tried }: { steps: StepDraft[]; onChange(steps: StepDraft[]): void; tried: boolean }) {
  const change = (index: number, patch: Partial<StepDraft>) => onChange(steps.map((s, i) => (i === index ? { ...s, ...patch } : s)))
  const swap = (a: number, b: number) => {
    const next = [...steps]
    ;[next[a], next[b]] = [next[b], next[a]]
    onChange(next)
  }
  const add = () => onChange([...steps, { id: crypto.randomUUID().slice(0, 8), kind: 'action', label: '', done: '', days: '' }])
  return (
    <>
      <List>
        <ListHeader>{copy.careHeader}</ListHeader>
      </List>
      {steps.map((step, index) => {
        const errors = tried ? stepErrors(step) : { label: false, done: false, days: false }
        const name = format(copy.careStep, { number: String(index + 1) })
        return (
          <section key={step.id} aria-label={name}>
            <List>
              <ListHeader>{name}</ListHeader>
              <SelectField label={copy.careKindLabel} value={step.kind} onChange={(kind) => change(index, { kind: kind as StepDraft['kind'] })}>
                <option value="action">{copy.careKinds.action}</option>
                <option value="wait">{copy.careKinds.wait}</option>
              </SelectField>
              <Field label={copy.careLabelLabel} value={step.label} onChange={(label) => change(index, { label })} required error={errors.label ? requiredMessage : undefined} />
              {step.kind === 'action' ? (
                <Field label={copy.careDoneLabel} value={step.done} onChange={(done) => change(index, { done })} required error={errors.done ? requiredMessage : undefined} />
              ) : (
                <Field
                  label={copy.careDaysLabel}
                  type="number"
                  inputMode="numeric"
                  value={step.days}
                  onChange={(days) => change(index, { days })}
                  required
                  error={errors.days ? requiredMessage : undefined}
                />
              )}
            </List>
            <div className="ui-actionrow">
              {index > 0 && (
                <AppButton size="small" color="medium" fill="outline" onClick={() => swap(index, index - 1)}>
                  {copy.careUp}
                </AppButton>
              )}
              {index < steps.length - 1 && (
                <AppButton size="small" color="medium" fill="outline" onClick={() => swap(index, index + 1)}>
                  {copy.careDown}
                </AppButton>
              )}
              <AppButton size="small" color="danger" fill="outline" onClick={() => onChange(steps.filter((_, i) => i !== index))}>
                {copy.careRemove}
              </AppButton>
            </div>
          </section>
        )
      })}
      <AppButton fill="clear" onClick={add}>
        {copy.careAdd}
      </AppButton>
      <Hint>{copy.careHint}</Hint>
    </>
  )
}
