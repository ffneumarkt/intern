import type { CheckInput } from '../api/material'
import { content } from '../content'
import { requiredMessage } from './required'

// What a guided test (Measurements, RegulatorMeasurements) reports to the page that records the check.
export interface Measured {
  // Whether the user changed any of the defaults.
  touched: boolean
  // Why it cannot be saved: a reading is missing, or one that is not possible.
  problem: 'missing' | 'impossible' | null
  // The suggested result; null while there is a problem.
  passes: boolean | null
  // The readings as the check stores them.
  input: Partial<CheckInput>
}

export const notMeasured: Measured = { touched: false, problem: 'missing', passes: null, input: {} }

// What is wrong with a reading, once the user has tried to save: empty, or not a number.
export const readingProblem = (text: string, value: number | null, showErrors?: boolean): string | undefined =>
  !showErrors || value !== null ? undefined : text.trim() === '' ? requiredMessage : content.site.common.validation.numberRequired
