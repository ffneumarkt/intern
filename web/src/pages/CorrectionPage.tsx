import { useState } from 'react'
import { List, ListHeader, Note, Row, RowLabel } from '@/components/ui/list'
import { useNavigate, useParams } from 'react-router-dom'
import { correctCheck, correctUse, deleteCheck, deleteUse } from '../api/admin'
import { AdminRefusedError } from '../api/errors'
import { listHistory, listUseKinds, type CheckInput, type HistoryEntry, type UseKind } from '../api/material'
import { Field, SelectField, TextAreaField } from '../components/Field'
import Loaded from '../components/Loaded'
import Page from '../components/Page'
import { requiredMessage, showFirstInvalid } from '../components/required'
import { useDialogs } from '../components/useDialogs'
import { ActionBar, BlockButton, ErrorText, Hint, NoAccess } from '../components/ui'
import { content, format } from '../content'
import { formatMbar, leakLoss } from '../material/measurements'
import { pressureSeconds, staticSeconds } from '../material/regulator'
import { paths } from '../routes'
import { useSession } from '../session'
import { futureDateMessage, isFuture, today } from '../today'
import { useBusy } from '../useBusy'
import { useResource } from '../useResource'

const copy = content.admin.corrections
const common = content.site.common

// Corrects or deletes one use or check of an item. The old values stay in the record of corrections.
export default function CorrectionPage() {
  const { itemId = '', recordId = '' } = useParams()
  const { holds } = useSession()
  const resource = useResource(async () => {
    const [history, useKinds] = await Promise.all([listHistory(itemId), listUseKinds()])
    return { history, useKinds }
  })
  return (
    <Page title={copy.title} back={paths.itemHistory(itemId)}>
      {!holds('corrections') ? (
        <NoAccess />
      ) : (
        <Loaded resource={resource}>
          {({ history, useKinds }) => {
            const entry = history.find((h) => h.id === recordId)
            if (!entry) return <p>{copy.notFound}</p>
            return <CorrectionForm key={entry.id} entry={entry} useKinds={useKinds} />
          }}
        </Loaded>
      )}
    </Page>
  )
}

const results: Record<CheckInput['result'], string> = {
  passed: content.material.checkResults.passed,
  defect: content.material.checkResults.defect,
  retired: content.material.checkResults.retired,
}

function CorrectionForm({ entry, useKinds }: { entry: HistoryEntry; useKinds: UseKind[] }) {
  const navigate = useNavigate()
  const { confirm } = useDialogs()
  const [date, setDate] = useState(entry.date)
  const [kind, setKind] = useState(entry.use?.kind ?? '')
  const [recordedBy, setRecordedBy] = useState(entry.use?.recordedByName ?? '')
  const [result, setResult] = useState<CheckInput['result']>(entry.check?.result ?? 'passed')
  const [note, setNote] = useState(entry.use?.note ?? entry.check?.note ?? '')
  const [tried, setTried] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { busy, once } = useBusy()
  const isUse = entry.kind === 'use'

  const save = () =>
    once(async () => {
      if (!date) {
        setTried(true)
        showFirstInvalid()
        return
      }
      if (isFuture(date)) {
        setError(futureDateMessage)
        return
      }
      setError(null)
      try {
        if (isUse) await correctUse(entry.id, { date, kind, recordedByName: recordedBy, note })
        else await correctCheck(entry.id, { date, result, note })
        navigate(paths.itemHistory(entry.itemId))
      } catch {
        setError(common.errors.saveFailed)
      }
    })

  const remove = async () => {
    if (!(await confirm({ message: format(copy.deleteConfirm, { title: entry.title, date: entry.date }), confirmText: common.actions.delete, destructive: true }))) return
    setError(null)
    try {
      if (isUse) await deleteUse(entry.id)
      else await deleteCheck(entry.id)
      navigate(paths.itemHistory(entry.itemId))
    } catch (err) {
      setError(err instanceof AdminRefusedError ? copy.decidingResultRefused : common.errors.deleteFailed)
    }
  }

  return (
    <>
      <Hint>
        <strong>{entry.title}</strong>
      </Hint>
      <List>
        <Field label={copy.dateLabel} type="date" max={today()} value={date} onChange={setDate} required error={tried && !date ? requiredMessage : undefined} />
        {isUse ? (
          <>
            <SelectField label={copy.kindLabel} value={kind} onChange={setKind}>
              {useKinds.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.name}
                </option>
              ))}
            </SelectField>
            <Field label={copy.recordedByLabel} value={recordedBy} onChange={setRecordedBy} />
          </>
        ) : (
          <SelectField label={copy.resultLabel} value={result} onChange={(value) => setResult(value as CheckInput['result'])}>
            {(Object.keys(results) as CheckInput['result'][]).map((r) => (
              <option key={r} value={r}>
                {results[r]}
              </option>
            ))}
          </SelectField>
        )}
        <TextAreaField label={copy.noteLabel} value={note} onChange={setNote} />
      </List>
      {entry.check && <ReadingsList check={entry.check} />}
      <ErrorText>{error}</ErrorText>
      <ActionBar>
        <BlockButton disabled={busy} onClick={save}>
          {common.actions.save}
        </BlockButton>
        <BlockButton color="danger" fill="clear" onClick={remove}>
          {copy.deleteButton}
        </BlockButton>
      </ActionBar>
    </>
  )
}

// What was measured in the check, to look up (older checks ran 60 seconds, so no duration is named); a correction does not change it.
function ReadingsList({ check }: { check: NonNullable<HistoryEntry['check']> }) {
  const labels = content.material.measurements.readings
  const regulator = content.material.regulator.readings
  const rows: [string, number][] = []
  if (check.readings) {
    const { start, end, opening } = check.readings
    rows.push([labels.start, start], [labels.recordedEnd, end], [labels.loss, leakLoss(start, end)], [labels.opening, opening])
  }
  if (check.regulator) {
    rows.push(
      [format(regulator.lowEnd, { seconds: pressureSeconds }), check.regulator.lowEnd],
      [format(regulator.mediumEnd, { seconds: pressureSeconds }), check.regulator.mediumEnd],
      [regulator.staticStart, check.regulator.staticStart],
      [format(regulator.staticEnd, { staticSeconds }), check.regulator.staticEnd],
    )
  }
  if (rows.length === 0) return null
  return (
    <section aria-label={labels.header}>
      <List>
        <ListHeader>{labels.header}</ListHeader>
        {rows.map(([label, value]) => (
          <Row key={label}>
            <RowLabel>{label}</RowLabel>
            <Note slot="end">{format(labels.value, { value: formatMbar(value) })}</Note>
          </Row>
        ))}
      </List>
    </section>
  )
}
