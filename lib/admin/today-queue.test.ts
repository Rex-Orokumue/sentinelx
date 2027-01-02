import { describe, it, expect, vi } from 'vitest'
import { fakeSupabase } from '@/lib/testing/fake-supabase'

const state = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('@/lib/supabase/server', () => ({ createClient: () => state.client }))

import { getTodayQueue } from './today-queue'

const now = new Date('2027-01-10T12:00:00Z')
const cup = (o: Record<string, unknown>) => ({
  id: 'c1', title: 'DLS Cup', status: 'registration_open', max_players: 24, is_test: false,
  registration_start: '2027-01-08T09:00:00Z', registration_end: '2027-01-20T21:00:00Z', created_at: '2027-01-01T00:00:00Z', ...o,
})

function queue(tables: Record<string, Record<string, unknown>[]>, role: 'admin' | 'moderator' = 'admin') {
  state.client = fakeSupabase(tables).client
  return getTodayQueue(role, now)
}

const base = {
  withdrawal_requests: [{ id: 'w1', amount: 1000, status: 'pending', requested_at: '2027-01-09T10:00:00Z', profiles: { username: 'ada' } }],
  marketplace_listings: [{ id: 'l1', title: 'Account', status: 'pending', created_at: '2027-01-10T09:00:00Z', seller: { username: 'sam' } }],
  matches: [{ id: 'm1', round: 'final', status: 'disputed', scheduled_at: null, is_full_day: false, noshow_flagged_at: null, created_at: '2027-01-10T08:00:00Z', player_a: { username: 'a' }, player_b: { username: 'b' }, team_a: null, team_b: null, tournament: { title: 'DLS Cup' }, match_results: [{ count: 2 }] }],
  tournaments: [cup({})],
}

describe('getTodayQueue', () => {
  it('ranks the overdue withdrawal first and links each kind', async () => {
    const { items } = await queue(base)
    expect(items.map((i) => [i.kind, i.href, i.severity])).toEqual([
      ['withdrawal', '/admin/wallet', 'overdue'],
      ['result_disputed', '/admin/results', 'normal'],
      ['exchange_listing', '/admin/exchange', 'normal'],
    ])
    expect(items[0].dueAt).toBe('2027-01-10T10:00:00.000Z')
  })

  it('never includes withdrawals for a moderator', async () => {
    const { items } = await queue(base, 'moderator')
    expect(items.map((i) => i.kind)).not.toContain('withdrawal')
  })

  it('flags a cup whose registration has ended as overdue, ignoring test cups', async () => {
    const { items } = await queue({ tournaments: [cup({ registration_end: '2027-01-09T21:00:00Z' }), cup({ id: 'c2', is_test: true, registration_end: '2027-01-09T21:00:00Z' })] })
    expect(items).toEqual([expect.objectContaining({ kind: 'close_registration', href: '/admin/tournaments/c1/bracket', severity: 'overdue' })])
  })

  it('shows a cadence gap when nothing is open and nothing was announced for a week', async () => {
    const { items } = await queue({ tournaments: [cup({ status: 'completed', registration_start: '2027-01-01T09:00:00Z' })] })
    expect(items).toEqual([expect.objectContaining({ kind: 'cadence_gap', href: '/admin/templates', severity: 'due_soon' })])
  })

  it('is empty and names the next cup to close when nothing needs doing', async () => {
    const result = await queue({ tournaments: [cup({})] })
    expect(result.items).toEqual([])
    expect(result.nextClosing).toEqual({ title: 'DLS Cup', registrationEnd: '2027-01-20T21:00:00Z' })
  })
})
