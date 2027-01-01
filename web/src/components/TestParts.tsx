import { Pause, Play, Square, type LucideIcon } from 'lucide-react'
import { content, format } from '../content'
import { formatMbar, formatStep, stepMbar, stepsDown, stepsUp } from '../material/measurements'
import { useCountdown } from '../material/useCountdown'
import { StepField } from './Field'
import { AppButton, Checklist } from './ui'

// The parts the guided tests (Measurements, RegulatorMeasurements) are made of.

function IconButton({ icon: Icon, label, className, color, onClick }: { icon: LucideIcon; label: string; className: string; color?: 'medium'; onClick(): void }) {
  return (
    <AppButton fill="outline" color={color} className={`size-14 px-0 ${className}`} aria-label={label} onClick={onClick}>
      <Icon className="size-6" aria-hidden="true" />
    </AppButton>
  )
}

// The seconds to wait before a pressure is read. `label` names it where a test has more than one.
export function Countdown({ seconds, label }: { seconds: number; label?: string }) {
  const copy = content.material.measurements
  const countdown = useCountdown(seconds)
  const started = countdown.running || countdown.paused || countdown.done
  return (
    <div className="ui-countdown" role={label ? 'group' : undefined} aria-label={label}>
      {/* Always shown, so nothing moves on a click. */}
      <div role="timer" className="ui-countdown-time" data-running={countdown.running} data-done={countdown.done}>
        {format(copy.remainingSeconds, { seconds: countdown.remaining })}
      </div>
      <div className="ui-countdown-buttons">
        {!countdown.running && !countdown.paused && <IconButton icon={Play} label={format(copy.startCountdown, { seconds })} className="col-start-2" onClick={countdown.start} />}
        {countdown.running && <IconButton icon={Pause} label={copy.pauseCountdown} className="col-start-2" onClick={countdown.pause} />}
        {countdown.paused && <IconButton icon={Play} label={copy.resumeCountdown} className="col-start-2" onClick={countdown.resume} />}
        {started && <IconButton icon={Square} label={copy.stopCountdown} className="col-start-3" color="medium" onClick={countdown.reset} />}
      </div>
    </div>
  )
}

// What to do before or after the controls next to it: a guide for beginners, only read.
export function Steps({ texts, values }: { texts: string[]; values: Record<string, string | number> }) {
  return (
    <div className="ui-steps">
      <Checklist items={texts.map((text) => format(text, values))} />
    </div>
  )
}

// A reading with −0,5 −0,1 before and +0,1 +0,5 after it.
export function QuickField({ name, label, text, value, onChange, error }: { name: string; label: string; text: string; value: number | null; onChange(text: string): void; error?: string }) {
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
