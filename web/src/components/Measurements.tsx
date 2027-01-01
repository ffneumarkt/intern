import { List, ListHeader } from '@/components/ui/list'
import { useLayoutEffect, useRef, useState } from 'react'
import { content, format } from '../content'
import {
  formatMbar,
  leakLimitMbar,
  leakOk,
  leakReadingProblem,
  leakSeconds,
  leakStartMbar,
  measurementsPass,
  openingHint,
  openingMaxMbar,
  openingMinMbar,
  parseMbar,
} from '../material/measurements'
import ListNote from './ListNote'
import { readingProblem, type Measured } from './measured'
import { Countdown, QuickField, Steps } from './TestParts'

const stepValues = {
  start: formatMbar(leakStartMbar),
  limit: formatMbar(leakLimitMbar),
  seconds: leakSeconds,
  min: formatMbar(openingMinMbar),
  max: formatMbar(openingMaxMbar),
}

// The two readings of the mask test: the Dichtprüfung with a 15 second countdown (it always starts at −10
// mbar, so only the pressure at the end is entered) and the Öffnungsdruck of the exhalation valve. Both start with a default: a tight mask, and the Öffnungsdruck the page passes.
export default function Measurements({ openingDefault, onChange, showErrors }: { openingDefault: number; onChange(measured: Measured): void; showErrors?: boolean }) {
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
    const missing = end === null || opening === null
    report.current({
      touched,
      problem: missing ? 'missing' : leakReadingProblem(end) ? 'impossible' : null,
      passes: measurementsPass(end, opening),
      input: missing ? {} : { leakStartMbar, leakEndMbar: end, openingPressureMbar: opening },
    })
  }, [end, opening, touched])

  const copy = content.material.measurements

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
        <Steps texts={copy.steps.leak} values={stepValues} />
        <Countdown seconds={leakSeconds} />
        <QuickField
          name={format(copy.readings.end, { seconds: leakSeconds })}
          label={format(copy.endPressureLabel, { seconds: leakSeconds })}
          text={endText}
          value={end}
          onChange={change(setEndText)}
          error={readingProblem(endText, end, showErrors) ?? impossible ?? undefined}
        />
        {end !== null && !impossible && (
          <ListNote tone={leakOk(end) ? 'ok' : 'bad'}>
            {format(leakOk(end) ? copy.leakOk : copy.leakTooHigh, { seconds: leakSeconds, end: formatMbar(end), limit: formatMbar(leakLimitMbar) })}
          </ListNote>
        )}
        <Steps texts={copy.steps.afterLeak} values={stepValues} />
      </List>

      <List>
        <ListHeader>{copy.openingHeader}</ListHeader>
        <Steps texts={copy.steps.opening} values={stepValues} />
        <QuickField name={copy.readings.opening} label={copy.openingPressureLabel} text={openingText} value={opening} onChange={change(setOpeningText)} error={readingProblem(openingText, opening, showErrors)} />
        {opening !== null && (
          <ListNote tone={openingMessage === null ? 'ok' : 'bad'}>
            {openingMessage === null
              ? format(copy.openingOk, { value: formatMbar(opening) })
              : format(copy.openingBad, { value: formatMbar(opening), reason: openingMessage })}
          </ListNote>
        )}
        <Steps texts={copy.steps.afterOpening} values={stepValues} />
      </List>
    </>
  )
}
