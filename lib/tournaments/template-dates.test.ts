import { describe, it, expect } from 'vitest'
import { addDays, datesFromSchedule, scheduleFromDates, nextTitle, DEFAULT_SCHEDULE } from './template-dates'

describe('addDays', () => {
  it('crosses month and year ends', () => {
    expect(addDays('2027-01-31', 1)).toBe('2027-02-01')
    expect(addDays('2026-12-30', 5)).toBe('2027-01-04')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
  })
})

describe('datesFromSchedule', () => {
  it('builds WAT datetime-local values from day offsets', () => {
    const schedule = { regOpen: { day: 0, time: '09:00' }, regClose: { day: 3, time: '21:00' }, start: { day: 4, time: '18:00' }, end: { day: 10, time: '21:00' } }
    expect(datesFromSchedule('2027-01-29', schedule)).toEqual({
      registrationStart: '2027-01-29T09:00', registrationEnd: '2027-02-01T21:00',
      tournamentStart: '2027-02-02T18:00', tournamentEnd: '2027-02-08T21:00',
    })
  })
})

describe('scheduleFromDates', () => {
  it('turns a cup’s stored instants back into WAT offsets', () => {
    // 23:30Z on the 4th is 00:30 on the 5th in Lagos.
    const s = scheduleFromDates({
      registration_start: '2027-01-04T23:30:00Z', registration_end: '2027-01-07T20:00:00Z',
      tournament_start: '2027-01-08T17:00:00Z', tournament_end: null,
    })
    expect(s.regOpen).toEqual({ day: 0, time: '00:30' })
    expect(s.regClose).toEqual({ day: 2, time: '21:00' })
    expect(s.start).toEqual({ day: 3, time: '18:00' })
    expect(s.end).toEqual(DEFAULT_SCHEDULE.end)
  })
  it('falls back to the default when the cup has no registration start', () => {
    expect(scheduleFromDates({ registration_start: null, registration_end: null, tournament_start: null, tournament_end: null })).toEqual(DEFAULT_SCHEDULE)
  })
})

describe('nextTitle', () => {
  it('increments the trailing number', () => {
    expect(nextTitle('DLS Cup 3')).toBe('DLS Cup 4')
    expect(nextTitle('DLS Cup #9')).toBe('DLS Cup #10')
    expect(nextTitle('DLS Cup')).toBe('DLS Cup 2')
    // A year is not a sequence number.
    expect(nextTitle('FC Mobile League 2027')).toBe('FC Mobile League 2027 2')
    expect(nextTitle('x'.repeat(120)).length).toBeLessThanOrEqual(120)
  })
})
