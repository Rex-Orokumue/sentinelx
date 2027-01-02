import { describe, it, expect } from 'vitest'
import { computePlayBy, effectiveDeadline, deadlinePassed, canReportNoShow } from './deadlines'
import { matchWindow } from './scheduling'

const at = (s: string) => new Date(s)
// 5 March 2027, 00:00 WAT
const SCHEDULED = '2027-03-04T23:00:00.000Z'

describe('computePlayBy', () => {
  it('ends the round after the gap', () => {
    expect(computePlayBy(SCHEDULED, 3)).toBe('2027-03-07T23:00:00.000Z')
    expect(computePlayBy(null, 3)).toBeNull()
  })
})

describe('effectiveDeadline', () => {
  it('uses play_by when set', () => {
    expect(effectiveDeadline({ playBy: '2027-03-07T23:00:00.000Z', scheduledAt: SCHEDULED })).toBe('2027-03-07T23:00:00.000Z')
  })
  it('falls back to the end of the WAT match day, as before', () => {
    const noon = '2027-03-05T11:00:00.000Z'
    expect(effectiveDeadline({ playBy: null, scheduledAt: noon })).toBe('2027-03-05T23:00:00.000Z')
    expect(deadlinePassed({ playBy: null, scheduledAt: noon }, at('2027-03-05T22:59:59.000Z'))).toBe(false)
    expect(deadlinePassed({ playBy: null, scheduledAt: noon }, at('2027-03-05T23:00:00.000Z'))).toBe(true)
    expect(effectiveDeadline({ playBy: null, scheduledAt: null })).toBeNull()
  })
})

describe('an agreed kick-off after the deadline', () => {
  const noon = '2027-03-05T11:00:00.000Z'
  it('holds the deadline until check-in has closed for it', () => {
    const match = { playBy: null, scheduledAt: noon, agreedAt: '2027-03-06T17:00:00.000Z' }
    expect(effectiveDeadline(match)).toBe('2027-03-06T17:30:00.000Z')
    expect(deadlinePassed(match, at('2027-03-06T00:00:00.000Z'))).toBe(false)
  })
  it('changes nothing when the agreed time is before the deadline', () => {
    expect(effectiveDeadline({ playBy: null, scheduledAt: noon, agreedAt: noon })).toBe('2027-03-05T23:00:00.000Z')
  })
})

describe('canReportNoShow', () => {
  const base = { reporterCheckedIn: true, opponentCheckedIn: false, agreedAt: '2027-03-05T19:00:00.000Z', deadline: '2027-03-07T23:00:00.000Z' }
  it('opens 30 minutes after the agreed time', () => {
    expect(canReportNoShow({ ...base, now: at('2027-03-05T19:30:00.000Z') })).toBe(false)
    expect(canReportNoShow({ ...base, now: at('2027-03-05T19:30:00.001Z') })).toBe(true)
  })
  it('without an agreed time opens in the last 24 hours', () => {
    const none = { ...base, agreedAt: null }
    expect(canReportNoShow({ ...none, now: at('2027-03-06T23:00:00.000Z') })).toBe(false)
    expect(canReportNoShow({ ...none, now: at('2027-03-06T23:00:00.001Z') })).toBe(true)
    expect(canReportNoShow({ ...none, deadline: null, now: at('2027-03-09T00:00:00.000Z') })).toBe(false)
  })
  it('needs the reporter present and the opponent absent', () => {
    const now = at('2027-03-05T20:00:00.000Z')
    expect(canReportNoShow({ ...base, reporterCheckedIn: false, now })).toBe(false)
    expect(canReportNoShow({ ...base, opponentCheckedIn: true, now })).toBe(false)
  })
})

describe('matchWindow with a play-by', () => {
  it('ends at play_by instead of the round gap', () => {
    expect(matchWindow({ scheduledAt: SCHEDULED, roundGapDays: 1, playBy: '2027-03-09T23:00:00.000Z' }).end).toBe('2027-03-09T23:00:00.000Z')
    expect(matchWindow({ scheduledAt: SCHEDULED, roundGapDays: 1, playBy: null }).end).toBe('2027-03-05T23:00:00.000Z')
  })
})
