import { AppButton } from './ui'
import { List, ListHeader } from '@/components/ui/list'
import { useEffect, useRef, useState } from 'react'
import { content, format } from '../content'
import {
  formatMbar,
  leakLimitMbar,
  leakLoss,
  leakOk,
  leakReadingProblem,
  leakSeconds,
  leakStartMbar,
  openingHint,
  parseMbar,
} from '../material/measurements'
import { useCountdown } from '../material/useCountdown'
import { Field } from './Field'
import ListNote from './ListNote'
import { requiredMessage } from './required'

export interface Readings {
  start: number | null
  end: number | null
  opening: number | null
}

// The two readings of the mask test, as on the paper sheet: the Dichtprüfung with a 60 second
// countdown and the Öffnungsdruck of the exhalation valve. Reports the parsed numbers (null while a
// field is empty or not a number); the page decides what they mean for the result.
export default function Measurements({ onChange, showErrors }: { onChange(readings: Readings): void; showErrors?: boolean }) {
  const [startText, setStartText] = useState(formatMbar(leakStartMbar))
  const [endText, setEndText] = useState('')
  const [openingText, setOpeningText] = useState('')
  const countdown = useCountdown(leakSeconds)

  const start = parseMbar(startText)
  const end = parseMbar(endText)
  const opening = parseMbar(openingText)

  const report = useRef(onChange)
  useEffect(() => {
    report.current = onChange
  })
  useEffect(() => {
    report.current({ start, end, opening })
  }, [start, end, opening])

  const copy = content.material.measurements

  // What is wrong with a reading, once the user has tried to save: empty, or not a number.
  const problem = (text: string, value: number | null) =>
    !showErrors || value !== null ? undefined : text.trim() === '' ? requiredMessage : content.site.common.validation.numberRequired

  // A reading no mask could give is refused at once, not only after Speichern.
  const impossible = start !== null && end !== null ? leakReadingProblem(start, end) : null
  const loss = start !== null && end !== null && !impossible ? leakLoss(start, end) : null
  const openingMessage = opening !== null ? openingHint(opening) : null

  return (
    <>
      <List>
        <ListHeader>{copy.leakHeader}</ListHeader>
        <ListNote>{format(copy.leakSpec, { limit: leakLimitMbar, seconds: leakSeconds })}</ListNote>
        <Field label={copy.startPressureLabel} value={startText} autoComplete="off" autoCapitalize="off" onChange={setStartText} required error={problem(startText, start)} />
        <div className="ui-countdown">
          {(countdown.running || countdown.done) && (
            <div role="timer" className="ui-countdown-time" data-done={countdown.done}>
              {format(copy.remainingSeconds, { seconds: countdown.remaining })}
            </div>
          )}
          {countdown.done && <ListNote>{copy.countdownDone}</ListNote>}
          {countdown.running || countdown.done ? (
            <div className="ui-countdown-buttons">
              <AppButton expand="block" fill="outline" onClick={countdown.start}>
                {copy.restartCountdown}
              </AppButton>
              <AppButton expand="block" fill="outline" color="medium" onClick={countdown.reset}>
                {copy.stopCountdown}
              </AppButton>
            </div>
          ) : (
            <AppButton expand="block" disabled={start === null} onClick={countdown.start}>
              {format(copy.startCountdown, { seconds: leakSeconds })}
            </AppButton>
          )}
        </div>
        <Field label={format(copy.endPressureLabel, { seconds: leakSeconds })} value={endText} autoComplete="off" autoCapitalize="off" onChange={setEndText} required error={problem(endText, end) ?? impossible ?? undefined} />
        {loss !== null && (
          <ListNote tone={leakOk(loss) ? 'ok' : 'bad'}>
            {leakOk(loss)
              ? format(copy.leakOk, { loss: formatMbar(loss) })
              : format(copy.leakTooHigh, { loss: formatMbar(loss), limit: leakLimitMbar })}
          </ListNote>
        )}
      </List>

      <List>
        <ListHeader>{copy.openingHeader}</ListHeader>
        <ListNote>{copy.openingSpec}</ListNote>
        <Field label={copy.openingPressureLabel} inputMode="decimal" value={openingText} autoComplete="off" autoCapitalize="off" onChange={setOpeningText} required error={problem(openingText, opening)} />
        {opening !== null && (
          <ListNote tone={openingMessage === null ? 'ok' : 'bad'}>
            {openingMessage === null
              ? format(copy.openingOk, { value: formatMbar(opening) })
              : format(copy.openingBad, { value: formatMbar(opening), reason: openingMessage })}
          </ListNote>
        )}
      </List>
    </>
  )
}
