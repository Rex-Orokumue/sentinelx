import { describe, it, expect } from 'vitest'
import { confirmationSchedule, confirmationStep } from './confirm-timeline'

const START = '2027-03-10T17:00:00.000Z'
const at = (s: string) => new Date(s)

describe('confirmationSchedule', () => {
  it('asks at T-72, reminds at T-36 and releases at T-24', () => {
    expect(confirmationSchedule(START)).toEqual({
      askAt: '2027-03-07T17:00:00.000Z', remindAt: '2027-03-09T05:00:00.000Z', releaseAt: '2027-03-09T17:00:00.000Z',
    })
  })
})

describe('confirmationStep', () => {
  const entry = { startAt: START, requestedAt: '2027-03-07T17:00:00.000Z', confirmedAt: null }
  it('walks ask, remind, release', () => {
    expect(confirmationStep({ ...entry, requestedAt: null, now: at('2027-03-07T16:59:00.000Z') })).toBeNull()
    expect(confirmationStep({ ...entry, requestedAt: null, now: at('2027-03-07T17:00:00.000Z') })).toBe('ask')
    expect(confirmationStep({ ...entry, now: at('2027-03-08T00:00:00.000Z') })).toBeNull()
    expect(confirmationStep({ ...entry, now: at('2027-03-09T05:00:00.000Z') })).toBe('remind')
    expect(confirmationStep({ ...entry, now: at('2027-03-09T17:00:00.000Z') })).toBe('release')
  })
  it('never releases someone who was not given 12 hours to answer', () => {
    const now = at('2027-03-09T18:00:00.000Z')
    expect(confirmationStep({ ...entry, requestedAt: null, now })).toBe('ask')
    expect(confirmationStep({ ...entry, requestedAt: '2027-03-09T17:00:00.000Z', now })).toBe('remind')
  })
  it('leaves confirmed entrants and started cups alone', () => {
    expect(confirmationStep({ ...entry, confirmedAt: 'x', now: at('2027-03-09T18:00:00.000Z') })).toBeNull()
    expect(confirmationStep({ ...entry, now: at(START) })).toBeNull()
  })
})
