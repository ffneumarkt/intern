import { AppButton } from './ui'
import { List, ListHeader } from '@/components/ui/list'
import { useLayoutEffect, useRef, useState } from 'react'
import { content, format } from '../content'
import {
  formatMbar,
  formatStep,
  leakLimitMbar,
  leakLoss,
  leakOk,
  leakReadingProblem,
  leakSeconds,
  leakStartMbar,
  openingHint,
  parseMbar,
  stepMbar,
  stepsDown,
  stepsUp,
} from '../material/measurements'
import { useCountdown } from '../material/useCountdown'
import { StepField } from './Field'
import ListNote from './ListNote'
import { requiredMessage } from './required'

export interface Readings {
  start: number | null
  end: number | null
  opening: number | null
  // Whether the user changed any of the defaults.
  touched: boolean
}

// The two readings of the mask test, as on the paper sheet: the Dichtprüfung with a 60 second
// countdown and the Öffnungsdruck of the exhalation valve. Reports the parsed numbers (null while a
// field is empty or not a number); the page decides what they mean for the result. All three start with
// a default: a tight mask at −10 mbar, and the Öffnungsdruck the page passes.
export default function Measurements({ openingDefault, onChange, showErrors }: { openingDefault: number; onChange(readings: Readings): void; showErrors?: boolean }) {
  const [startText, setStartText] = useState(formatMbar(leakStartMbar))
  // null follows the start pressure, until the user changes it.
  const [ownEndText, setOwnEndText] = useState<string | null>(null)
  const endText = ownEndText ?? startText
  const [openingText, setOpeningText] = useState(formatMbar(openingDefault))
  const [touched, setTouched] = useState(false)
  const countdown = useCountdown(leakSeconds)

  const start = parseMbar(startText)
  const end = parseMbar(endText)
  const opening = parseMbar(openingText)

  // Before the first paint, so Speichern never sees the form without its defaults.
  const report = useRef(onChange)
  useLayoutEffect(() => {
    report.current = onChange
  })
  useLayoutEffect(() => {
    report.current({ start, end, opening, touched })
  }, [start, end, opening, touched])

  const copy = content.material.measurements

  // What is wrong with a reading, once the user has tried to save: empty, or not a number.
  const problem = (text: string, value: number | null) =>
    !showErrors || value !== null ? undefined : text.trim() === '' ? requiredMessage : content.site.common.validation.numberRequired

  // A reading no mask could give is refused at once, not only after Speichern.
  const impossible = start !== null && end !== null ? leakReadingProblem(start, end) : null
  const loss = start !== null && end !== null && !impossible ? leakLoss(start, end) : null
  const openingMessage = opening !== null ? openingHint(opening) : null

  const change = (set: (text: string) => void) => (text: string) => {
    set(text)
    setTouched(true)
  }

  return (
    <>
      <List>
        <ListHeader>{copy.leakHeader}</ListHeader>
        <QuickField name={copy.readings.start} label={copy.startPressureLabel} text={startText} value={start} onChange={change(setStartText)} error={problem(startText, start)} />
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
            <AppButton expand="block" fill="outline" disabled={start === null} onClick={countdown.start}>
              {format(copy.startCountdown, { seconds: leakSeconds })}
            </AppButton>
          )}
        </div>
        <QuickField
          name={format(copy.readings.end, { seconds: leakSeconds })}
          label={format(copy.endPressureLabel, { seconds: leakSeconds })}
          text={endText}
          value={end}
          onChange={change(setOwnEndText)}
          error={problem(endText, end) ?? impossible ?? undefined}
        />
        <Verdict
          spec={format(copy.leakSpec, { limit: leakLimitMbar, seconds: leakSeconds })}
          ok={loss !== null && leakOk(loss) ? format(copy.leakOk, { loss: formatMbar(loss) }) : undefined}
          bad={loss !== null && !leakOk(loss) ? format(copy.leakTooHigh, { loss: formatMbar(loss), limit: leakLimitMbar }) : undefined}
        />
      </List>

      <List>
        <ListHeader>{copy.openingHeader}</ListHeader>
        <QuickField name={copy.readings.opening} label={copy.openingPressureLabel} text={openingText} value={opening} onChange={change(setOpeningText)} error={problem(openingText, opening)} />
        <Verdict
          spec={copy.openingSpec}
          ok={opening !== null && openingMessage === null ? format(copy.openingOk, { value: formatMbar(opening) }) : undefined}
          bad={opening !== null && openingMessage !== null ? format(copy.openingBad, { value: formatMbar(opening), reason: openingMessage }) : undefined}
        />
      </List>
    </>
  )
}

// A reading with −0,5 −0,1 before and +0,1 +0,5 after it.
function QuickField({ name, label, text, value, onChange, error }: { name: string; label: string; text: string; value: number | null; onChange(text: string): void; error?: string }) {
  const button = (step: number) => (
    <AppButton
      key={step}
      fill="outline"
      color="medium"
      className="w-11 px-0 text-[15px] tabular-nums"
      disabled={value === null}
      aria-label={format(content.material.measurements.stepAria, { name, step: formatStep(step) })}
      onClick={() => value !== null && onChange(formatMbar(stepMbar(value, step)))}
    >
      {formatStep(step)}
    </AppButton>
  )
  return <StepField label={label} value={text} onChange={onChange} required error={error} before={stepsDown.map(button)} after={stepsUp.map(button)} />
}

// One line per test: the verdict with the limit behind it. A missed limit is named by the verdict itself.
function Verdict({ spec, ok, bad }: { spec: string; ok?: string; bad?: string }) {
  if (bad) return <ListNote tone="bad">{bad}</ListNote>
  if (!ok) return <ListNote>{spec}</ListNote>
  return (
    <ListNote tone="ok">
      <span>{ok}</span> <span className="font-normal text-muted-foreground">({spec})</span>
    </ListNote>
  )
}
