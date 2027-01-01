import { content, format } from '../content'
import { formatMbar, round } from './measurements'

// The test of a Lungenautomat: without Mitteldruck (from 7,5 mbar the pressure may change by 1 mbar within 60
// seconds), with Mitteldruck (the Niederdruck may rise from 0 by 8 mbar within 60 seconds) and the static
// Überdruck (1 to 3,9 mbar, changing by at most 0,2 mbar within 15 seconds).
export const lowStartMbar = 7.5
export const lowChangeMbar = 1
export const mediumMaxMbar = 8
export const pressureSeconds = 60
export const staticMinMbar = 1
export const staticMaxMbar = 3.9
export const staticChangeMbar = 0.2
export const staticSeconds = 15
// What the Überdruck starts at for an item without an earlier reading.
export const staticStartMbar = 2.5

// As stored in the readings of a check.
export interface RegulatorReadings {
  lowEnd: number
  mediumEnd: number
  staticStart: number
  staticEnd: number
}

export const change = (start: number, end: number): number => round(Math.abs(end - start))

export const lowOk = (end: number): boolean => change(lowStartMbar, end) <= lowChangeMbar
export const mediumOk = (end: number): boolean => end <= mediumMaxMbar
export const staticStartOk = (value: number): boolean => value >= staticMinMbar && value <= staticMaxMbar
export const staticChangeOk = (start: number, end: number): boolean => change(start, end) <= staticChangeMbar

export const regulatorPasses = (r: RegulatorReadings): boolean =>
  lowOk(r.lowEnd) && mediumOk(r.mediumEnd) && staticStartOk(r.staticStart) && staticChangeOk(r.staticStart, r.staticEnd)

// The readings of a recorded check; undefined for a check without them.
export function regulatorReadings(stored: unknown): RegulatorReadings | undefined {
  const r = stored as Partial<RegulatorReadings> | null | undefined
  const complete = r && [r.lowEnd, r.mediumEnd, r.staticStart, r.staticEnd].every((value) => typeof value === 'number')
  return complete ? (r as RegulatorReadings) : undefined
}

// The Überdruck of the latest check that has one; `history` is newest first.
export const latestStatic = (history: { check?: { regulator?: RegulatorReadings } }[]): number =>
  history.find((h) => h.check?.regulator)?.check?.regulator?.staticStart ?? staticStartMbar

// The readings of a check for its history entry.
export function regulatorDetail(readings?: RegulatorReadings): string | undefined {
  if (!readings) return undefined
  return format(content.material.history.regulatorDetail, {
    lowStart: formatMbar(lowStartMbar),
    lowEnd: formatMbar(readings.lowEnd),
    mediumEnd: formatMbar(readings.mediumEnd),
    staticStart: formatMbar(readings.staticStart),
    staticEnd: formatMbar(readings.staticEnd),
  })
}
