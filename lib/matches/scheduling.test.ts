import { describe, it, expect } from 'vitest'
import {
  matchWindow,
  validateSlots,
  suggestSlots,
  nextState,
  expireStale,
  canProposeMore,
  canShowOpponentNumber,
  deriveSchedulingView,
  currentMatchStep,
  type Proposal,
} from './scheduling'

// 2027-03-05 00:00 WAT
const DAY = '2027-03-04T23:00:00.000Z'
const win = matchWindow({ scheduledAt: DAY, roundGapDays: 1 })
const at = (iso: string) => new Date(iso)
// 10:00 WAT on the match day
const NOW = at('2027-03-05T09:00:00.000Z')

describe('matchWindow', () => {
  it('runs from scheduled_at for round_gap_days days', () => {
    expect(win).toEqual({ start: DAY, end: '2027-03-05T23:00:00.000Z' })
    expect(matchWindow({ scheduledAt: DAY, roundGapDays: 3 }).end).toBe('2027-03-07T23:00:00.000Z')
  })
})

describe('validateSlots', () => {
  const ok = '2027-03-05T17:00:00.000Z'
  it('accepts 1 to 3 future slots inside the window', () => {
    expect(validateSlots([ok], win, NOW)).toEqual({ ok: true, slots: [ok] })
    expect(validateSlots([ok, '2027-03-05T19:00:00.000Z', '2027-03-05T20:30:00.000Z'], win, NOW).ok).toBe(true)
  })
  it('normalizes offsets to UTC instants', () => {
    expect(validateSlots(['2027-03-05T18:00:00+01:00'], win, NOW)).toEqual({ ok: true, slots: [ok] })
  })
  it('rejects none, more than 3, duplicates and junk', () => {
    expect(validateSlots([], win, NOW)).toEqual({ ok: false, error: 'no_slots' })
    expect(validateSlots([ok, ok, ok, ok], win, NOW)).toEqual({ ok: false, error: 'too_many_slots' })
    expect(validateSlots([ok, '2027-03-05T18:00:00+01:00'], win, NOW)).toEqual({ ok: false, error: 'duplicate_slot' })
    expect(validateSlots(['soon'], win, NOW)).toEqual({ ok: false, error: 'invalid_slot' })
  })
  it('needs at least 30 minutes notice', () => {
    expect(validateSlots(['2027-03-05T09:29:59.000Z'], win, NOW)).toEqual({ ok: false, error: 'slot_too_soon' })
    expect(validateSlots(['2027-03-05T09:30:00.000Z'], win, NOW).ok).toBe(true)
  })
  it('includes the window start and excludes its end', () => {
    const early = at('2027-03-01T00:00:00.000Z')
    expect(validateSlots([DAY], win, early).ok).toBe(true)
    expect(validateSlots(['2027-03-04T22:59:00.000Z'], win, early)).toEqual({ ok: false, error: 'slot_outside_window' })
    expect(validateSlots([win.end], win, early)).toEqual({ ok: false, error: 'slot_outside_window' })
  })
})

describe('suggestSlots', () => {
  it('offers the three WAT evening slots of an open day', () => {
    expect(suggestSlots(win, NOW)).toEqual([
      '2027-03-05T17:00:00.000Z',
      '2027-03-05T19:00:00.000Z',
      '2027-03-05T20:30:00.000Z',
    ])
  })
  it('skips slots that are already too close and rolls to the next open day', () => {
    const long = matchWindow({ scheduledAt: DAY, roundGapDays: 2 })
    // 19:45 WAT: only 21:30 is left today
    expect(suggestSlots(long, at('2027-03-05T18:45:00.000Z'))).toEqual([
      '2027-03-05T20:30:00.000Z',
      '2027-03-06T17:00:00.000Z',
      '2027-03-06T19:00:00.000Z',
    ])
  })
  it('is empty once the window is over', () => {
    expect(suggestSlots(win, at('2027-03-06T09:00:00.000Z'))).toEqual([])
  })
})

const p = (id: string, setId: string, over: Partial<Proposal> = {}): Proposal => ({
  id,
  setId,
  side: 'a',
  slotAt: '2027-03-05T17:00:00.000Z',
  status: 'pending',
  createdAt: '2027-03-05T08:00:00.000Z',
  ...over,
})
const statuses = (list: Proposal[]) => list.map((x) => x.status)

describe('proposal state machine', () => {
  const pending = [p('1', 's1'), p('2', 's1')]
  it('a new set supersedes the pending one', () => {
    const next = nextState(pending, { type: 'propose', added: [p('3', 's2', { side: 'b' })] })
    expect(statuses(next)).toEqual(['superseded', 'superseded', 'pending'])
  })
  it('accepting one slot supersedes the rest', () => {
    expect(statuses(nextState(pending, { type: 'accept', proposalId: '2' }))).toEqual(['superseded', 'accepted'])
  })
  it('accepting a slot that is not pending changes nothing', () => {
    const done = [p('1', 's1', { status: 'superseded' })]
    expect(nextState(done, { type: 'accept', proposalId: '1' })).toEqual(done)
  })
  it('decline and withdraw close the pending set only', () => {
    const list = [p('0', 's0', { status: 'superseded' }), ...pending]
    expect(statuses(nextState(list, { type: 'decline' }))).toEqual(['superseded', 'declined', 'declined'])
    expect(statuses(nextState(list, { type: 'withdraw' }))).toEqual(['superseded', 'withdrawn', 'withdrawn'])
  })
  it('expires a set 24 hours after it was sent', () => {
    const list = [p('1', 's1', { slotAt: '2027-03-09T17:00:00.000Z' })]
    expect(statuses(expireStale(list, at('2027-03-06T07:59:59.000Z')))).toEqual(['pending'])
    expect(statuses(expireStale(list, at('2027-03-06T08:00:00.000Z')))).toEqual(['expired'])
  })
  it('expires the whole set when its earliest slot passes', () => {
    const list = [p('1', 's1'), p('2', 's1', { slotAt: '2027-03-05T20:00:00.000Z' })]
    expect(statuses(expireStale(list, at('2027-03-05T17:00:00.000Z')))).toEqual(['expired', 'expired'])
  })
})

describe('canProposeMore', () => {
  it('allows 3 sets per side, counting sets not slots', () => {
    const two = [p('1', 's1'), p('2', 's1'), p('3', 's2'), p('4', 's3', { side: 'b' })]
    expect(canProposeMore(two, 'a')).toBe(true)
    expect(canProposeMore([...two, p('5', 's4')], 'a')).toBe(false)
    expect(canProposeMore([...two, p('5', 's4')], 'b')).toBe(true)
  })
})

describe('canShowOpponentNumber', () => {
  it.each([
    [false, false, true],
    [true, false, false],
    [false, true, false],
    [true, true, false],
  ])('blocked=%s hideForMinors=%s -> %s', (blockedEitherWay, hideForMinors, shown) => {
    expect(canShowOpponentNumber({ blockedEitherWay, hideForMinors })).toBe(shown)
  })
})

describe('deriveSchedulingView', () => {
  const base = { side: 'a' as const, agreedAt: null, now: at('2027-03-05T09:00:00.000Z') }
  const mine = p('1', 's1')
  const theirs = p('2', 's2', { side: 'b' })

  it('walks none → waiting / received → agreed → locked', () => {
    expect(deriveSchedulingView({ ...base, proposals: [] }).view).toBe('none')
    expect(deriveSchedulingView({ ...base, proposals: [mine] })).toMatchObject({ view: 'waiting', pending: [mine] })
    expect(deriveSchedulingView({ ...base, proposals: [theirs] })).toMatchObject({ view: 'received', pending: [theirs] })
    const agreedAt = '2027-03-05T19:00:00.000Z'
    expect(deriveSchedulingView({ ...base, proposals: [], agreedAt }).view).toBe('agreed')
    expect(deriveSchedulingView({ ...base, proposals: [theirs], agreedAt }).view).toBe('received')
    expect(deriveSchedulingView({ ...base, proposals: [], agreedAt, now: at('2027-03-05T18:45:00.000Z') }).view).toBe('locked')
  })

  it('ignores expired sets and reports the per-side limit', () => {
    const old = p('1', 's1', { createdAt: '2027-03-03T00:00:00.000Z' })
    expect(deriveSchedulingView({ ...base, proposals: [old] }).view).toBe('none')
    const three = ['s1', 's2', 's3'].map((s, i) => p(String(i), s, { status: 'superseded' }))
    expect(deriveSchedulingView({ ...base, proposals: three }).limitReached).toBe(true)
    expect(deriveSchedulingView({ ...base, side: 'b', proposals: three }).limitReached).toBe(false)
  })
})

describe('currentMatchStep', () => {
  const agreedAt = '2027-03-05T19:00:00.000Z'
  const base = { agreedAt: null as string | null, checkedIn: false, submitted: false, now: at('2027-03-05T18:00:00.000Z') }
  it('moves through agree, check in, play, submit', () => {
    expect(currentMatchStep(base)).toBe('agree')
    expect(currentMatchStep({ ...base, agreedAt })).toBe('checkIn')
    expect(currentMatchStep({ ...base, agreedAt, checkedIn: true })).toBe('play')
    expect(currentMatchStep({ ...base, checkedIn: true })).toBe('play')
    expect(currentMatchStep({ ...base, agreedAt, checkedIn: true, now: at('2027-03-05T19:31:00.000Z') })).toBe('submit')
    expect(currentMatchStep({ ...base, submitted: true })).toBe('submit')
  })
})
