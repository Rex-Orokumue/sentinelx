import { describe, it, expect } from 'vitest'
import {
  canCheckIn,
  checkInSummary,
  checkInVerdict,
  soleAttendee,
  checkInWindow,
  checkInTiming,
  CHECK_IN_OPENS_BEFORE_MIN,
  CHECK_IN_CLOSES_AFTER_MIN,
} from './check-in'

describe('checkInSummary', () => {
  const side = (name: string, flags: boolean[]) => ({
    name,
    roster: flags.map((checkedIn) => ({ checkedIn })),
  })
  it('solo: keeps the player wording', () => {
    expect(checkInSummary('both', null, null)).toBe('Both players checked in.')
    expect(checkInSummary('none', null, null)).toBe('Neither player checked in.')
  })
  it('team both: reports how many of each roster are present', () => {
    expect(checkInSummary('both', side('Alpha', [true, false]), side('Beta', [true, true]))).toBe(
      'Both squads have players checked in — Alpha 1 of 2, Beta 2 of 2.',
    )
  })
  it('team none: names squads, not players', () => {
    expect(checkInSummary('none', side('Alpha', [false]), side('Beta', [false]))).toBe('Neither squad checked in.')
  })
})

const base = {
  isParticipant: true,
  dayReached: true,
  status: 'scheduled',
  alreadyCheckedIn: false,
}

describe('canCheckIn', () => {
  it('allows a participant on match day while the match is open', () => {
    expect(canCheckIn(base)).toBe(true)
    expect(canCheckIn({ ...base, status: 'live' })).toBe(true)
  })

  it('refuses a non-participant', () => {
    expect(canCheckIn({ ...base, isParticipant: false })).toBe(false)
  })

  it('refuses before the match day has arrived', () => {
    expect(canCheckIn({ ...base, dayReached: false })).toBe(false)
  })

  it('refuses once the match is resolved', () => {
    for (const status of ['completed', 'forfeited', 'cancelled', 'disputed', 'bye']) {
      expect(canCheckIn({ ...base, status })).toBe(false)
    }
  })

  it('refuses a second check-in', () => {
    expect(canCheckIn({ ...base, alreadyCheckedIn: true })).toBe(false)
  })
})

describe('checkInVerdict', () => {
  it('reads both, one, and neither', () => {
    expect(checkInVerdict({ playerACheckedIn: true, playerBCheckedIn: true })).toBe('both')
    expect(checkInVerdict({ playerACheckedIn: true, playerBCheckedIn: false })).toBe('one')
    expect(checkInVerdict({ playerACheckedIn: false, playerBCheckedIn: true })).toBe('one')
    expect(checkInVerdict({ playerACheckedIn: false, playerBCheckedIn: false })).toBe('none')
  })
})

describe('soleAttendee', () => {
  it('names the player who turned up alone', () => {
    expect(soleAttendee({ playerACheckedIn: true, playerBCheckedIn: false }, 'a', 'b')).toBe('a')
    expect(soleAttendee({ playerACheckedIn: false, playerBCheckedIn: true }, 'a', 'b')).toBe('b')
  })

  it('names nobody when both or neither turned up', () => {
    expect(soleAttendee({ playerACheckedIn: true, playerBCheckedIn: true }, 'a', 'b')).toBeNull()
    expect(soleAttendee({ playerACheckedIn: false, playerBCheckedIn: false }, 'a', 'b')).toBeNull()
  })
})

describe('canCheckIn with an agreed time', () => {
  const agreedAt = '2027-03-05T19:00:00.000Z'
  const at = (iso: string) => ({ ...base, agreedAt, now: new Date(iso) })

  it('opens 15 minutes before and closes 30 minutes after, inclusive', () => {
    expect(canCheckIn(at('2027-03-05T18:44:59.999Z'))).toBe(false)
    expect(canCheckIn(at('2027-03-05T18:45:00.000Z'))).toBe(true)
    expect(canCheckIn(at('2027-03-05T19:30:00.000Z'))).toBe(true)
    expect(canCheckIn(at('2027-03-05T19:30:00.001Z'))).toBe(false)
  })

  it('is governed by the window, not the match day', () => {
    expect(canCheckIn({ ...at('2027-03-05T18:50:00.000Z'), dayReached: false })).toBe(true)
  })

  it('still refuses non-participants, repeats and resolved matches', () => {
    const open = at('2027-03-05T19:00:00.000Z')
    expect(canCheckIn({ ...open, isParticipant: false })).toBe(false)
    expect(canCheckIn({ ...open, alreadyCheckedIn: true })).toBe(false)
    expect(canCheckIn({ ...open, status: 'completed' })).toBe(false)
  })

  it('behaves as before when agreedAt is null', () => {
    expect(canCheckIn({ ...base, agreedAt: null })).toBe(true)
    expect(canCheckIn({ ...base, dayReached: false, agreedAt: null })).toBe(false)
  })
})

describe('check-in window', () => {
  const agreedAt = '2027-03-05T19:00:00.000Z'
  it('reports the bounds and which side of them we are on', () => {
    expect(CHECK_IN_OPENS_BEFORE_MIN).toBe(15)
    expect(CHECK_IN_CLOSES_AFTER_MIN).toBe(30)
    expect(checkInWindow(agreedAt)).toEqual({
      opensAt: '2027-03-05T18:45:00.000Z',
      closesAt: '2027-03-05T19:30:00.000Z',
    })
    expect(checkInTiming(agreedAt, new Date('2027-03-05T18:00:00.000Z'))).toBe('too_early')
    expect(checkInTiming(agreedAt, new Date('2027-03-05T19:00:00.000Z'))).toBe('open')
    expect(checkInTiming(agreedAt, new Date('2027-03-05T20:00:00.000Z'))).toBe('closed')
  })
})
