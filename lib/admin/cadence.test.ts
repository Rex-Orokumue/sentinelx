import { describe, it, expect } from 'vitest'
import { cadenceGap, weeksWithoutAnnouncement, weekStartsFrom } from './cadence'

const cup = (o: Partial<Parameters<typeof cadenceGap>[0][number]> = {}) => ({
  status: 'completed', registration_start: '2027-01-01T09:00:00Z', created_at: '2026-12-01T00:00:00Z', is_test: false, ...o,
})
const now = new Date('2027-01-10T12:00:00Z')

describe('cadenceGap', () => {
  it('is a gap when the last announcement is 7 days old and nothing is open', () => {
    expect(cadenceGap([cup()], now)).toEqual({ gap: true, daysSince: 9 })
  })
  it('is not a gap while a cup is open for registration', () => {
    expect(cadenceGap([cup({ status: 'registration_open' })], now).gap).toBe(false)
  })
  it('is not a gap with a recent or scheduled announcement', () => {
    expect(cadenceGap([cup({ registration_start: '2027-01-05T09:00:00Z' })], now).gap).toBe(false)
    expect(cadenceGap([cup({ status: 'upcoming', registration_start: '2027-01-20T09:00:00Z' })], now).gap).toBe(false)
  })
  it('ignores test, draft and cancelled cups', () => {
    const recent = '2027-01-09T09:00:00Z'
    const cups = [cup(), cup({ is_test: true, registration_start: recent }), cup({ status: 'draft', registration_start: recent }), cup({ status: 'cancelled', registration_start: recent })]
    expect(cadenceGap(cups, now).gap).toBe(true)
  })
  it('is a gap with no announced cup at all', () => {
    expect(cadenceGap([], now)).toEqual({ gap: true, daysSince: null })
  })
})

describe('weeks', () => {
  it('lists Lagos Monday week starts', () => {
    // Sunday 23:30 UTC is already Monday in Lagos.
    expect(weekStartsFrom(new Date('2027-01-03T23:30:00Z'), 2)).toEqual(['2027-01-04', '2027-01-11'])
  })
  it('marks the weeks with no announced cup', () => {
    const cups = [cup({ registration_start: '2027-01-05T09:00:00Z' })]
    expect(weeksWithoutAnnouncement(cups, ['2027-01-04', '2027-01-11'])).toEqual(['2027-01-11'])
  })
})
