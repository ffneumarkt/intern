import { useLayoutEffect, useRef, useState } from 'react'
import { List, ListHeader } from '@/components/ui/list'
import { content, format } from '../content'
import { formatMbar, parseMbar } from '../material/measurements'
import {
  change,
  lowChangeMbar,
  lowOk,
  lowStartMbar,
  mediumMaxMbar,
  mediumOk,
  pressureSeconds,
  regulatorPasses,
  staticChangeMbar,
  staticChangeOk,
  staticMaxMbar,
  staticMinMbar,
  staticSeconds,
  staticStartOk,
} from '../material/regulator'
import ListNote from './ListNote'
import { readingProblem, type Measured } from './measured'
import { Countdown, QuickField, Steps } from './TestParts'

const copy = content.material.regulator
const values = {
  lowStart: formatMbar(lowStartMbar),
  lowChange: formatMbar(lowChangeMbar),
  lowMin: formatMbar(lowStartMbar - lowChangeMbar),
  lowMax: formatMbar(lowStartMbar + lowChangeMbar),
  mediumMax: formatMbar(mediumMaxMbar),
  seconds: pressureSeconds,
  staticMin: formatMbar(staticMinMbar),
  staticMax: formatMbar(staticMaxMbar),
  staticChange: formatMbar(staticChangeMbar),
  staticSeconds,
}

// The three parts of the Lungenautomat test, each with its steps and countdown. The first two always start at the
// same pressure, so only the one at the end is entered. Every reading starts as if nothing had changed, and the
// Überdruck with the default the page passes.
export default function RegulatorMeasurements({ staticDefault, onChange, showErrors }: { staticDefault: number; onChange(measured: Measured): void; showErrors?: boolean }) {
  const [lowText, setLowText] = useState(formatMbar(lowStartMbar))
  const [mediumText, setMediumText] = useState('0')
  const [startText, setStartText] = useState(formatMbar(staticDefault))
  // null follows the first Überdruck, until the user changes it.
  const [ownEndText, setOwnEndText] = useState<string | null>(null)
  const endText = ownEndText ?? startText
  const [touched, setTouched] = useState(false)

  const lowEnd = parseMbar(lowText)
  const mediumEnd = parseMbar(mediumText)
  const staticStart = parseMbar(startText)
  const staticEnd = parseMbar(endText)

  // Before the first paint, so Speichern never sees the form without its defaults.
  const report = useRef(onChange)
  useLayoutEffect(() => {
    report.current = onChange
  })
  useLayoutEffect(() => {
    if (lowEnd === null || mediumEnd === null || staticStart === null || staticEnd === null) {
      report.current({ touched, problem: 'missing', passes: null, input: {} })
      return
    }
    const readings = { lowEnd, mediumEnd, staticStart, staticEnd }
    const impossible = Object.values(readings).some((value) => value < 0)
    report.current({ touched, problem: impossible ? 'impossible' : null, passes: impossible ? null : regulatorPasses(readings), input: { readings } })
  }, [lowEnd, mediumEnd, staticStart, staticEnd, touched])

  const edit = (set: (text: string) => void) => (text: string) => {
    set(text)
    setTouched(true)
  }
  const possible = (value: number | null): value is number => value !== null && value >= 0
  // A pressure below 0 is refused at once, a missing one only after Speichern.
  const field = (label: string, text: string, value: number | null, set: (text: string) => void) => (
    <QuickField
      name={label}
      label={format(copy.fieldLabel, { name: label })}
      text={text}
      value={value}
      onChange={edit(set)}
      error={value !== null && value < 0 ? copy.belowZero : readingProblem(text, value, showErrors)}
    />
  )
  const verdict = (ok: boolean, okText: string, badText: string, value: number) => (
    <ListNote tone={ok ? 'ok' : 'bad'}>{format(ok ? okText : badText, { ...values, value: formatMbar(value) })}</ListNote>
  )
  const labels = copy.readings

  return (
    <>
      <List>
        <ListHeader>{copy.lowHeader}</ListHeader>
        <Steps texts={copy.steps.low} values={values} />
        <Countdown seconds={pressureSeconds} label={format(copy.countdownAria, { name: copy.lowHeader })} />
        {field(format(labels.lowEnd, values), lowText, lowEnd, setLowText)}
        {possible(lowEnd) && verdict(lowOk(lowEnd), copy.lowOk, copy.lowBad, lowEnd)}
        <Steps texts={copy.steps.afterLow} values={values} />
      </List>

      <List>
        <ListHeader>{copy.mediumHeader}</ListHeader>
        <Steps texts={copy.steps.medium} values={values} />
        <Countdown seconds={pressureSeconds} label={format(copy.countdownAria, { name: copy.mediumHeader })} />
        {field(format(labels.mediumEnd, values), mediumText, mediumEnd, setMediumText)}
        {possible(mediumEnd) && verdict(mediumOk(mediumEnd), copy.mediumOk, copy.mediumBad, mediumEnd)}
      </List>

      <List>
        <ListHeader>{copy.staticHeader}</ListHeader>
        <Steps texts={copy.steps.static} values={values} />
        {field(labels.staticStart, startText, staticStart, setStartText)}
        {possible(staticStart) && verdict(staticStartOk(staticStart), copy.staticOk, copy.staticBad, staticStart)}
        <Steps texts={copy.steps.staticWait} values={values} />
        <Countdown seconds={staticSeconds} label={format(copy.countdownAria, { name: copy.staticHeader })} />
        {field(format(labels.staticEnd, values), endText, staticEnd, setOwnEndText)}
        {possible(staticStart) && possible(staticEnd) && verdict(staticChangeOk(staticStart, staticEnd), copy.changeOk, copy.changeBad, change(staticStart, staticEnd))}
      </List>
    </>
  )
}
