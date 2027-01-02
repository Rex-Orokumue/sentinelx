import { describe, it, expect } from 'vitest'
import { fakeSupabase } from '@/lib/testing/fake-supabase'
import { getCalendar } from './calendar-data'

const cup = (o: Record<string, unknown> = {}) => ({
  id: 'c1', title: 'DLS Cup', status: 'registration_open', is_test: false, created_at: '2026-12-20T00:00:00Z',
  registration_start: '2027-01-05T08:00:00Z', registration_end: '2027-01-10T20:00:00Z',
  tournament_start: '2027-01-12T17:00:00Z', tournament_end: '2027-01-17T20:00:00Z', game: { name: 'DLS' }, ...o,
})
const now = new Date('2027-01-06T12:00:00Z')
const load = (cups: Record<string, unknown>[]) => getCalendar(fakeSupabase({ tournaments: cups }).client as never, now, 3)

describe('getCalendar', () => {
  it('groups each cup’s dates by Lagos week and game, and marks weeks with no announcement', async () => {
    const weeks = await load([cup()])
    expect(weeks.map((w) => [w.start, w.gap])).toEqual([['2027-01-04', false], ['2027-01-11', true], ['2027-01-18', true]])
    expect(weeks[0].games).toEqual([{ game: 'DLS', events: [
      { id: 'c1', title: 'DLS Cup', label: 'Registration opens', at: '2027-01-05T08:00:00Z' },
      { id: 'c1', title: 'DLS Cup', label: 'Registration closes', at: '2027-01-10T20:00:00Z' },
    ] }])
    expect(weeks[1].games[0].events.map((e) => e.label)).toEqual(['Starts', 'Final'])
  })
  it('shows each round once, at its first fixture', async () => {
    const match = (round: string, scheduled_at: string, tournament_id = 'c1') => ({ tournament_id, round, scheduled_at })
    const weeks = await getCalendar(fakeSupabase({
      tournaments: [cup()],
      matches: [match('semi_final', '2027-01-14T17:00:00Z'), match('semi_final', '2027-01-13T17:00:00Z'), match('final', '2027-01-15T17:00:00Z', 'draft-cup')],
    }).client as never, now, 3)
    const rounds = weeks[1].games[0].events.filter((e) => e.label.startsWith('Round'))
    expect(rounds).toEqual([{ id: 'c1', title: 'DLS Cup', label: 'Round: semi-finals', at: '2027-01-13T17:00:00Z' }])
  })
  it('leaves out draft, cancelled and test cups', async () => {
    const weeks = await load([cup({ status: 'draft' }), cup({ status: 'cancelled' }), cup({ is_test: true })])
    expect(weeks.every((w) => w.gap && w.games.length === 0)).toBe(true)
  })
})
