import { describe, it, expect } from 'vitest'
import { payoutState, isLate, formatRemaining } from './payout-timer'

const req = '2027-01-01T00:00:00.000Z'
const at = (hours: number, ms = 0) => new Date(Date.parse(req) + hours * 3_600_000 + ms)

describe('payoutState', () => {
  it.each([
    [0, 0, 'ok'], [12, -1, 'ok'], [12, 0, 'warn12'], [20, -1, 'warn12'], [20, 0, 'warn20'],
    [24, 0, 'warn20'], [24, 1, 'overdue'],
  ])('at %ih %ims is %s', (h, ms, state) => {
    expect(payoutState(req, at(h, ms)).state).toBe(state)
  })

  it('reports the deadline and the time left', () => {
    const s = payoutState(req, at(21))
    expect(s.dueAt).toBe('2027-01-02T00:00:00.000Z')
    expect(s.remainingMs).toBe(3 * 3_600_000)
  })
})

describe('isLate', () => {
  it('is late only after more than 24h', () => {
    expect(isLate(req, at(24).toISOString())).toBe(false)
    expect(isLate(req, at(24, 1).toISOString())).toBe(true)
  })
})

describe('formatRemaining', () => {
  it('words time left and time over', () => {
    expect(formatRemaining(3 * 3_600_000 + 10 * 60_000)).toBe('3h 10m left')
    expect(formatRemaining(45 * 60_000)).toBe('45m left')
    expect(formatRemaining(-2 * 3_600_000)).toBe('2h 0m overdue')
    expect(formatRemaining(-50 * 3_600_000)).toBe('2d 2h overdue')
  })
})
