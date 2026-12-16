import { Plus } from 'lucide-react'
import { List } from '@/components/ui/list'
import { useState } from 'react'
import { BarcodeTakenError } from '../api/errors'
import type { CheckType, Item, ItemInput, Location } from '../api/material'
import { content, format } from '../content'
import { variantLabel } from '../material/variants'
import { futureDateMessage, isFuture, today } from '../today'
import { useBusy } from '../useBusy'
import { Field, SelectField, TextAreaField } from './Field'
import { showFirstInvalid, requiredMessage } from './required'
import { ActionBar, BlockButton, ErrorText } from './ui'

interface ItemFormProps {
  item?: Item
  // Allowed variants of the item's category (e.g. mask mount types "5-Punkt", "2-Punkt").
  variants?: string[]
  // The places the item can be in; a new item starts in the default one.
  locations: Location[]
  // Offered as "last checked on" dates; left out when editing.
  checkTypes?: CheckType[]
  submitLabel: string
  onSave(input: Omit<ItemInput, 'categoryId'>, lastChecked: Record<string, string>): Promise<void>
}

export default function ItemForm({ item, variants = [], locations, checkTypes = [], submitLabel, onSave }: ItemFormProps) {
  const [name, setName] = useState(item?.name ?? '')
  const [variant, setVariant] = useState(item?.variant ?? '')
  const [serial, setSerial] = useState(item?.serial ?? '')
  const [barcode, setBarcode] = useState(item?.barcode ?? '')
  const [manufacturedOn, setManufacturedOn] = useState(item?.manufacturedOn ?? '')
  const [note, setNote] = useState(item?.note ?? '')
  const [locationId, setLocationId] = useState(item?.locationId ?? locations.find((l) => l.isDefault)?.id ?? '')
  const [lastChecked, setLastChecked] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  // Set by the first press of Speichern: only then do the required fields show their error.
  const [tried, setTried] = useState(false)
  const { busy, once } = useBusy()

  const fields = content.material.itemForm.fields
  const hasOrphanVariant = Boolean(variant && !variants.includes(variant))
  const variantOptions = hasOrphanVariant ? [...variants, variant] : variants
  const showVariant = variantOptions.length > 0
  const variantRequired = variants.length > 0

  const save = async () => {
    if (!name.trim() || (variantRequired && !variant)) {
      setTried(true)
      showFirstInvalid()
      return
    }
    const dates = Object.fromEntries(
      checkTypes.filter((t) => lastChecked[t.id]).map((t) => [t.id, lastChecked[t.id]]),
    )
    if (Object.values(dates).some(isFuture)) {
      setError(futureDateMessage)
      return
    }
    setError(null)
    try {
      await onSave({ name, variant, serial, barcode, manufacturedOn, note, locationId }, dates)
    } catch (err) {
      setError(err instanceof BarcodeTakenError ? content.material.itemForm.barcodeTaken : content.site.common.errors.saveFailed)
    }
  }

  return (
    <>
      <List>
        <Field label={fields.name} value={name} onChange={setName} required error={tried && !name.trim() ? requiredMessage : undefined} />
        {showVariant && (
          <SelectField
            label={fields.variant}
            value={variant}
            onChange={setVariant}
            required={variantRequired}
            error={tried && variantRequired && !variant ? requiredMessage : undefined}
          >
            {!variantRequired && <option value="">{content.material.itemForm.noVariantOption}</option>}
            {variantOptions.map((v) => (
              <option key={v} value={v}>
                {variantLabel(v)}
              </option>
            ))}
          </SelectField>
        )}
        <Field label={fields.serial} value={serial} onChange={setSerial} autoCapitalize="off" />
        <Field label={fields.barcode} value={barcode} onChange={setBarcode} autoCapitalize="off" />
        <Field label={fields.manufacturedOn} type="date" value={manufacturedOn} onChange={setManufacturedOn} />
        <SelectField label={fields.location} value={locationId} onChange={setLocationId}>
          {locations.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </SelectField>
        <TextAreaField label={fields.note} value={note} onChange={setNote} />
        {checkTypes.map((t) => (
          <Field
            key={t.id}
            label={format(fields.lastChecked, { name: t.name })}
            type="date"
            max={today()}
            value={lastChecked[t.id] ?? ''}
            onChange={(date) => setLastChecked((dates) => ({ ...dates, [t.id]: date }))}
          />
        ))}
      </List>
      {error && <ErrorText>{error}</ErrorText>}
      <ActionBar>
        <BlockButton disabled={busy} onClick={() => once(save)}>
          {!item && <Plus aria-hidden="true" />}
          {submitLabel}
        </BlockButton>
      </ActionBar>
    </>
  )
}
