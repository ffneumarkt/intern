import { Pause, Play, Square, type LucideIcon } from 'lucide-react'
import { AppButton, Checklist } from './ui'
import { List, ListHeader } from '@/components/ui/list'
import { useLayoutEffect, useRef, useState } from 'react'
import { content, format } from '../content'
import {
  formatMbar,
  formatStep,
  leakLimitMbar,
  leakOk,
  leakReadingProblem,
  leakSeconds,
  leakStartMbar,
  openingHint,
  openingMaxMbar,
  openingMinMbar,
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
  end: number | null
  opening: number | null
  // Whether the user changed any of the defaults.
  touched: boolean
}

// The two readings of the mask test: the Dichtprüfung with a 15 second countdown (it always starts at −10
// mbar, so only the pressure at the end is entered) and the Öffnungsdruck of the exhalation valve. Reports
// the parsed numbers (null while a field is empty or not a number); the page decides what they mean for the
// result. Both start with a default: a tight mask, and the Öffnungsdruck the page passes.
export default function Measurements({ openingDefault, onChange, showErrors }: { openingDefault: number; onChange(readings: Readings): void; showErrors?: boolean }) {
  const [endText, setEndText] = useState(formatMbar(leakStartMbar))
  const [openingText, setOpeningText] = useState(formatMbar(openingDefault))
  const [touched, setTouched] = useState(false)

  const end = parseMbar(endText)
  const opening = parseMbar(openingText)

  // Before the first paint, so Speichern never sees the form without its defaults.
  const report = useRef(onChange)
  useLayoutEffect(() => {
    report.current = onChange
  })
  useLayoutEffect(() => {
    report.current({ end, opening, touched })
  }, [end, opening, touched])

  const copy = content.material.measurements

  // What is wrong with a reading, once the user has tried to save: empty, or not a number.
  const problem = (text: string, value: number | null) =>
    !showErrors || value !== null ? undefined : text.trim() === '' ? requiredMessage : content.site.common.validation.numberRequired

  // A reading no mask could give is refused at once, not only after Speichern.
  const impossible = end !== null ? leakReadingProblem(end) : null
  const openingMessage = opening !== null ? openingHint(opening) : null

  const change = (set: (text: string) => void) => (text: string) => {
    set(text)
    setTouched(true)
  }

  return (
    <>
      <List>
        <ListHeader>{copy.leakHeader}</ListHeader>
        <Steps texts={copy.steps.leak} />
        <Countdown />
        <QuickField
          name={format(copy.readings.end, { seconds: leakSeconds })}
          label={format(copy.endPressureLabel, { seconds: leakSeconds })}
          text={endText}
          value={end}
          onChange={change(setEndText)}
          error={problem(endText, end) ?? impossible ?? undefined}
        />
        {end !== null && !impossible && (
          <ListNote tone={leakOk(end) ? 'ok' : 'bad'}>
            {format(leakOk(end) ? copy.leakOk : copy.leakTooHigh, { seconds: leakSeconds, end: formatMbar(end), limit: formatMbar(leakLimitMbar) })}
          </ListNote>
        )}
        <Steps texts={copy.steps.afterLeak} />
      </List>

      <List>
        <ListHeader>{copy.openingHeader}</ListHeader>
        <Steps texts={copy.steps.opening} />
        <QuickField name={copy.readings.opening} label={copy.openingPressureLabel} text={openingText} value={opening} onChange={change(setOpeningText)} error={problem(openingText, opening)} />
        {opening !== null && (
          <ListNote tone={openingMessage === null ? 'ok' : 'bad'}>
            {openingMessage === null
              ? format(copy.openingOk, { value: formatMbar(opening) })
              : format(copy.openingBad, { value: formatMbar(opening), reason: openingMessage })}
          </ListNote>
        )}
        <Steps texts={copy.steps.afterOpening} />
      </List>
    </>
  )
}

function IconButton({ icon: Icon, label, className, color, onClick }: { icon: LucideIcon; label: string; className: string; color?: 'medium'; onClick(): void }) {
  return (
    <AppButton fill="outline" color={color} className={`size-14 px-0 ${className}`} aria-label={label} onClick={onClick}>
      <Icon className="size-6" aria-hidden="true" />
    </AppButton>
  )
}

// The seconds to wait in the Dichtprüfung before the pressure is read.
function Countdown() {
  const copy = content.material.measurements
  const countdown = useCountdown(leakSeconds)
  const started = countdown.running || countdown.paused || countdown.done
  return (
    <div className="ui-countdown">
      {/* Always shown, so nothing moves on a click. */}
      <div role="timer" className="ui-countdown-time" data-running={countdown.running} data-done={countdown.done}>
        {format(copy.remainingSeconds, { seconds: countdown.remaining })}
      </div>
      <div className="ui-countdown-buttons">
        {!countdown.running && !countdown.paused && <IconButton icon={Play} label={format(copy.startCountdown, { seconds: leakSeconds })} className="col-start-2" onClick={countdown.start} />}
        {countdown.running && <IconButton icon={Pause} label={copy.pauseCountdown} className="col-start-2" onClick={countdown.pause} />}
        {countdown.paused && <IconButton icon={Play} label={copy.resumeCountdown} className="col-start-2" onClick={countdown.resume} />}
        {started && <IconButton icon={Square} label={copy.stopCountdown} className="col-start-3" color="medium" onClick={countdown.reset} />}
      </div>
    </div>
  )
}

const stepValues = {
  start: formatMbar(leakStartMbar),
  limit: formatMbar(leakLimitMbar),
  seconds: leakSeconds,
  min: formatMbar(openingMinMbar),
  max: formatMbar(openingMaxMbar),
}

// What to do before or after the controls next to it: a guide for beginners, only read.
function Steps({ texts }: { texts: string[] }) {
  return (
    <div className="ui-steps">
      <Checklist items={texts.map((text) => format(text, stepValues))} />
    </div>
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
