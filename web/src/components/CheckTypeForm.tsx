import { Plus } from 'lucide-react'
import { List } from '@/components/ui/list'
import { useState } from 'react'
import { CheckTypeInUseError } from '../api/errors'
import { createCheckType, deleteCheckType, updateCheckType, type CheckProcedure, type CheckType } from '../api/material'
import { content, format } from '../content'
import { useBusy } from '../useBusy'
import { CheckboxField, Field, SelectField } from './Field'
import { requiredMessage, showFirstInvalid } from './required'
import { useDialogs } from './useDialogs'
import { ActionBar, BlockButton, ErrorText } from './ui'

interface CheckTypeFormProps {
  categoryId: string
  checkType?: CheckType
  others: CheckType[]
  onDone(): void
}

export default function CheckTypeForm({ categoryId, checkType, others, onDone }: CheckTypeFormProps) {
  const [name, setName] = useState(checkType?.name ?? '')
  const [months, setMonths] = useState(checkType?.intervalMonths ? String(checkType.intervalMonths) : '')
  const [afterUse, setAfterUse] = useState(checkType?.afterUse ?? false)
  const [isDefault, setIsDefault] = useState(checkType?.isDefault ?? false)
  const [procedure, setProcedure] = useState<CheckProcedure>(checkType?.procedure ?? '')
  const [alsoSatisfies, setAlsoSatisfies] = useState(checkType?.alsoSatisfies ?? [])
  const [error, setError] = useState<string | null>(null)
  const [tried, setTried] = useState(false)
  const { busy, once } = useBusy()
  const { confirm } = useDialogs()

  const copy = content.material.manage.checkTypeForm
  const common = content.site.common

  const save = async () => {
    if (!name.trim()) {
      setTried(true)
      showFirstInvalid()
      return
    }
    const intervalMonths = Number(months) || 0
    if (!intervalMonths && !afterUse) {
      setError(copy.triggerRequired)
      return
    }
    setError(null)
    const input = { name, intervalMonths, afterUse, isDefault, procedure, alsoSatisfies }
    try {
      if (checkType) await updateCheckType(checkType.id, input)
      else await createCheckType({ ...input, categoryId })
      onDone()
    } catch {
      setError(common.errors.saveFailed)
    }
  }

  const remove = async (target: CheckType) => {
    if (!(await confirm({ message: format(common.dialogs.deleteConfirm, { name: target.name }), confirmText: common.actions.delete, destructive: true }))) return
    setError(null)
    try {
      await deleteCheckType(target.id)
      onDone()
    } catch (err) {
      setError(err instanceof CheckTypeInUseError ? copy.inUseError : common.errors.deleteFailed)
    }
  }

  return (
    <>
      <List>
        <Field label={copy.nameLabel} value={name} onChange={setName} required error={tried && !name.trim() ? requiredMessage : undefined} />
        <Field label={copy.intervalLabel} type="number" value={months} onChange={setMonths} />
        <CheckboxField label={copy.afterUseLabel} checked={afterUse} onChange={setAfterUse} />
        <CheckboxField label={copy.isDefaultLabel} checked={isDefault} onChange={setIsDefault} />
        <SelectField label={copy.procedureLabel} value={procedure} onChange={(value) => setProcedure(value as CheckProcedure)}>
          <option value="">{copy.procedures.plain}</option>
          <option value="mask">{copy.procedures.mask}</option>
          <option value="regulator">{copy.procedures.regulator}</option>
          <option value="bulk">{copy.procedures.bulk}</option>
        </SelectField>
        {others
          .filter((t) => t.id !== checkType?.id)
          .map((t) => (
            <CheckboxField
              key={t.id}
              label={format(copy.alsoSatisfiesLabel, { name: t.name })}
              checked={alsoSatisfies.includes(t.id)}
              onChange={(checked) =>
                setAlsoSatisfies((ids) => (checked ? [...ids, t.id] : ids.filter((id) => id !== t.id)))
              }
            />
          ))}
      </List>
      {error && <ErrorText>{error}</ErrorText>}
      <ActionBar>
        <BlockButton disabled={busy} onClick={() => once(save)}>
          {!checkType && <Plus aria-hidden="true" />}
          {checkType ? common.actions.save : copy.createSubmit}
        </BlockButton>
        {checkType && (
          <BlockButton color="danger" fill="clear" onClick={() => remove(checkType)}>
            {copy.deleteButton}
          </BlockButton>
        )}
      </ActionBar>
    </>
  )
}
