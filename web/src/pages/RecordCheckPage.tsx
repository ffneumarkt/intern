import { List } from '@/components/ui/list'
import { useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { listCheckTypes, listHistory, listItems, listLocations, recordCheck, type CheckInput } from '../api/material'
import { Field, SelectField, TextAreaField } from '../components/Field'
import Loaded from '../components/Loaded'
import { notMeasured, type Measured } from '../components/measured'
import Measurements from '../components/Measurements'
import RegulatorMeasurements from '../components/RegulatorMeasurements'
import { showFirstInvalid } from '../components/required'
import Page from '../components/Page'
import { useDialogs } from '../components/useDialogs'
import { useGoBack } from '../components/useGoBack'
import { content } from '../content'
import { latestOpening } from '../material/measurements'
import { latestStatic } from '../material/regulator'
import { paths } from '../routes'
import { futureDateMessage, isFuture, today } from '../today'
import { useBusy } from '../useBusy'
import { useResource } from '../useResource'
import { ActionBar, BlockButton, ErrorText, Hint } from '../components/ui'

const load = async (itemId: string) => {
  const [items, checkTypes, locations, history] = await Promise.all([listItems(), listCheckTypes(), listLocations(), listHistory(itemId)])
  return { items, checkTypes, locations, openingDefault: latestOpening(history), staticDefault: latestStatic(history) }
}

export default function RecordCheckPage() {
  const { itemId = '' } = useParams()
  const navigate = useNavigate()
  const goBack = useGoBack(paths.materialDue)
  // Opened from a row of the due list: back and saving return there, with its filter.
  const fromList = new URLSearchParams(useLocation().search).get('von') === 'liste'
  const resource = useResource(() => load(itemId))
  const [selectedType, setSelectedType] = useState('')
  const [date, setDate] = useState(today)
  const [result, setResult] = useState<CheckInput['result']>('passed')
  const [note, setNote] = useState('')
  // True once the user has picked a result, so the readings stop suggesting one.
  const [resultPicked, setResultPicked] = useState(false)
  // The truck picked after a passed check; null means the default location.
  const [locationId, setLocationId] = useState<string | null>(null)
  const [readings, setReadings] = useState<Measured>(notMeasured)
  // A new key starts the readings (fields, countdown) over.
  const [readingsKey, setReadingsKey] = useState(0)
  // Set by a Speichern with readings missing: only then do the empty ones show their error.
  const [triedSave, setTriedSave] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { busy, once } = useBusy()
  const { confirm } = useDialogs()

  const copy = content.material.recordCheck
  const results = content.material.checkResults
  const common = content.site.common

  return (
    <Page title={copy.title} back={fromList ? paths.materialDue : paths.item(itemId)}>
      <Loaded resource={resource}>
        {({ items, checkTypes, locations, openingDefault, staticDefault }) => {
          const item = items.find((i) => i.id === itemId)
          const types = checkTypes.filter((t) => t.categoryId === item?.categoryId)
          const checkTypeId = selectedType || (types.find((t) => t.isDefault) ?? types[0])?.id || ''
          const procedure = types.find((t) => t.id === checkTypeId)?.procedure
          const measured = procedure === 'mask' || procedure === 'regulator'
          // With readings the result is suggested from them until the user picks one.
          const passes = measured ? readings.passes : null
          const shownResult: CheckInput['result'] = !resultPicked && passes !== null ? (passes ? 'passed' : 'defect') : result
          // After a passed check the item is in the workshop, or on the truck that is picked. With a defect it stays where it is.
          const chosenLocation = locationId ?? locations.find((l) => l.isDefault)?.id ?? ''

          const save = async () => {
            if (isFuture(date)) {
              setError(futureDateMessage)
              return
            }
            if (measured && readings.problem === 'missing') {
              setTriedSave(true)
              setError(copy.missingReadings)
              showFirstInvalid()
              return
            }
            // A reading that is not possible, such as more underpressure than at the start.
            if (measured && readings.problem === 'impossible') {
              setTriedSave(true)
              setError(copy.invalidReadings)
              showFirstInvalid()
              return
            }
            setError(null)
            // The defaults look like a passed check, so saving them without a change is asked first.
            if (measured && !readings.touched && !(await confirm({ message: copy.unchangedConfirm, confirmText: copy.unchangedConfirmButton }))) return
            try {
              await recordCheck(itemId, {
                checkTypeId,
                date,
                result: shownResult,
                ...(shownResult === 'passed' && chosenLocation && { locationId: chosenLocation }),
                note,
                ...(measured && readings.input),
              })
              setNote('')
              setResult('passed')
              setResultPicked(false)
              setLocationId(null)
              setReadingsKey((k) => k + 1)
              setTriedSave(false)
              // On to the next item: back to the list it was opened from, else to the start of Material.
              if (!fromList) navigate(paths.dueList)
              else goBack()
            } catch {
              setError(common.errors.saveFailed)
            }
          }

          return (
            <>
              <Hint><strong>{item?.name}</strong></Hint>
              <List>
                <SelectField label={copy.checkTypeLabel} value={checkTypeId} onChange={setSelectedType}>
                  {types.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </SelectField>
                <Field label={copy.dateLabel} type="date" max={today()} value={date} onChange={setDate} />
              </List>
              {procedure === 'regulator' && <RegulatorMeasurements key={`${checkTypeId}:${readingsKey}`} staticDefault={staticDefault} onChange={setReadings} showErrors={triedSave} />}
              {procedure === 'mask' && <Measurements key={`${checkTypeId}:${readingsKey}`} openingDefault={openingDefault} onChange={setReadings} showErrors={triedSave} />}
              <List>
                <SelectField
                  label={copy.resultLabel}
                  value={shownResult}
                  valueClassName={
                    shownResult === 'passed'
                      ? 'font-semibold text-check-text'
                      : shownResult === 'defect'
                        ? 'font-semibold text-destructive'
                        : 'font-semibold text-foreground'
                  }
                  onChange={(value) => {
                    setResult(value as CheckInput['result'])
                    setResultPicked(true)
                  }}
                >
                  <option value="passed">{results.passed}</option>
                  <option value="defect">{results.defect}</option>
                  <option value="retired">{results.retired}</option>
                </SelectField>
                {shownResult === 'passed' && (
                  <SelectField label={copy.locationLabel} value={chosenLocation} onChange={setLocationId}>
                    {locations.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </SelectField>
                )}
                <TextAreaField label={copy.noteLabel} value={note} onChange={setNote} />
              </List>
              {error && <ErrorText>{error}</ErrorText>}
              <ActionBar>
                <BlockButton color="check" disabled={busy} onClick={() => once(save)}>
                  {common.actions.save}
                </BlockButton>
              </ActionBar>
            </>
          )
        }}
      </Loaded>
    </Page>
  )
}
