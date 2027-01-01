import { describe, expect, it } from 'vitest'
import { lowOk, mediumOk, regulatorDetail, regulatorPasses, regulatorReadings, staticChangeOk, staticStartOk } from './regulator'

const good = { lowEnd: 7.5, mediumEnd: 0, staticStart: 2.5, staticEnd: 2.5 }

describe('limits of the Lungenautomat test', () => {
  it('lets the pressure without Mitteldruck change by 1 mbar either way', () => {
    expect([6.5, 7.5, 8.5].every(lowOk)).toBe(true)
    expect([6.4, 8.6].some(lowOk)).toBe(false)
  })

  it('lets the Niederdruck rise by up to 8 mbar', () => {
    expect([0, 8].every(mediumOk)).toBe(true)
    expect(mediumOk(8.1)).toBe(false)
  })

  it('wants the Überdruck between 1 and 3,9 mbar', () => {
    expect([1, 3.9].every(staticStartOk)).toBe(true)
    expect([0.9, 4].some(staticStartOk)).toBe(false)
  })

  it('lets the Überdruck change by 0,2 mbar either way, without drift on decimals', () => {
    expect(staticChangeOk(2.5, 2.3)).toBe(true)
    expect(staticChangeOk(1.1, 1.3)).toBe(true)
    expect(staticChangeOk(2.5, 2.2)).toBe(false)
    expect(staticChangeOk(2.5, 2.8)).toBe(false)
  })

  it('passes only when all of them are met', () => {
    expect(regulatorPasses(good)).toBe(true)
    for (const bad of [{ lowEnd: 6 }, { mediumEnd: 9 }, { staticStart: 0.5, staticEnd: 0.5 }, { staticEnd: 2 }]) {
      expect(regulatorPasses({ ...good, ...bad })).toBe(false)
    }
  })
})

describe('recorded readings', () => {
  it('reads what the server stored, and nothing from a check without them', () => {
    expect(regulatorReadings(good)).toEqual(good)
    for (const none of [null, undefined, '', {}, { lowEnd: 7.5 }]) expect(regulatorReadings(none)).toBeUndefined()
  })

  it('writes them for the history', () => {
    expect(regulatorDetail({ lowEnd: 7.1, mediumEnd: 3, staticStart: 2.5, staticEnd: 2.4 })).toBe(
      'Ohne Mitteldruck 7,5 → 7,1 mbar, mit Mitteldruck 0 → 3 mbar, Überdruck 2,5 → 2,4 mbar',
    )
  })
})
