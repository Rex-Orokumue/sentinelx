import { createElement, Fragment } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { fakeSupabase } from '@/lib/testing/fake-supabase'

const calls: string[] = []
let tables: Record<string, Record<string, unknown>[]> = {}
vi.mock('@/lib/admin/auth', () => ({ requireAdmin: async () => void calls.push('requireAdmin') }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => (calls.push('adminClient'), fakeSupabase(tables).client),
}))

import { loadGrowth } from './growth'
import { ADMIN_NAV, visibleNav } from './nav'

// Wednesday 30 December 2026. The Lagos week began on Monday the 28th.
const NOW = new Date('2026-12-30T12:00:00Z')

const funnel = (week_start: string, signup_starts: number, confirmed: number, profile_completed: number, entered_within_7d: number) =>
  ({ week_start, signup_starts, confirmed, profile_completed, entered_within_7d })
const cup = (n: number, entrants: number) => ({
  tournament_id: `t${n}`, title: `Cup ${n}`, slug: `cup-${n}`, tournament_start: `2026-12-${String(n).padStart(2, '0')}T10:00:00Z`,
  max_players: 32, entrants, fill_pct: 50, returning_entrants: 1, returning_pct: 10,
})

const seeded = () => ({
  v_weekly_active_players: [
    { week_start: '2026-12-21', entered_active: 40, playing_active: 25 },
    { week_start: '2026-12-28', entered_active: 12, playing_active: 7 },
  ],
  v_signup_funnel_weekly: [
    funnel('2026-11-30', 0, 10, 8, 5),
    funnel('2026-12-07', 0, 10, 9, 8),
    funnel('2026-12-14', 0, 6, 4, 3),
    funnel('2026-12-21', 9, 5, 4, 1),
    funnel('2026-12-28', 4, 2, 1, 0),
  ],
  analytics_events: [{ created_at: '2026-12-22T09:00:00Z' }],
  v_cup_fill: [cup(3, 10), cup(20, 30), cup(10, 20)],
  v_repeat_play: [
    { cups_entered: 0, players: 80 }, { cups_entered: 1, players: 60 }, { cups_entered: 2, players: 20 },
    { cups_entered: 3, players: 10 }, { cups_entered: 4, players: 6 }, { cups_entered: 7, players: 4 },
  ],
  v_profile_completion_gap: [{ dormant: 143, recent: 5 }],
  v_payout_sla: [
    { week_start: '2026-12-14', requests: 4, resolved: 4, median_hours: 5, p90_hours: 30, within_24h: 3, pct_within_24h: 75 },
    { week_start: '2026-12-28', requests: 1, resolved: 0, median_hours: null, p90_hours: null, within_24h: 0, pct_within_24h: null },
  ],
  matches: [
    { id: 'm1', disputed_at: '2026-12-29T10:00:00Z', tournaments: { is_test: false } },
    { id: 'm2', disputed_at: '2026-12-29T10:00:00Z', tournaments: { is_test: true } },
    { id: 'm3', disputed_at: '2026-12-20T10:00:00Z', tournaments: { is_test: false } },
  ],
  v_cup_cadence: [
    { tournament_id: 't3', title: 'Cup 3', tournament_start: '2026-12-03T10:00:00Z', days_since_previous: null, days_since_start: 27 },
    { tournament_id: 't20', title: 'Cup 20', tournament_start: '2026-12-20T10:00:00Z', days_since_previous: 10, days_since_start: 10 },
  ],
})

const load = (data: Record<string, Record<string, unknown>[]> = seeded()) =>
  loadGrowth(fakeSupabase(data).client as never, NOW)

describe('loadGrowth', () => {
  it('reports this week in Lagos, with both weekly-active definitions', async () => {
    const s = await load()
    expect(s.weekStart).toBe('2026-12-28')
    expect(s.thisWeek).toMatchObject({ playingActive: 7, enteredActive: 12, signups: 2, signupsLastWeek: 5 })
  })

  it('measures entry within 7 days only on weeks whose 7 days have passed', async () => {
    // Weeks starting on or before 16 December: 5+8+3 of 10+10+6.
    expect((await load()).thisWeek.enteredWithin7dPct).toBe(61.5)
  })

  it('sums the funnel over the last four weeks and dates the events step', async () => {
    const s = await load()
    expect(s.funnel).toMatchObject({ from: '2026-12-07', signupStarts: 13, confirmed: 23, profileCompleted: 18, enteredWithin7d: 12 })
    expect(s.eventsSince).toBe('2026-12-22')
    // Events started inside the window, so starts to confirmed is not comparable yet.
    expect(s.funnel.confirmedPct).toBeNull()
  })

  it('lists the latest cups first and averages their entries', async () => {
    const s = await load()
    expect(s.cups.map((c) => c.title)).toEqual(['Cup 20', 'Cup 10', 'Cup 3'])
    expect(s.avgEntrants).toBe(20)
  })

  it('buckets repeat play and counts people who never entered', async () => {
    const s = await load()
    expect(s.retention).toEqual({ never: 80, one: 60, two: 20, three: 10, fourPlus: 10, repeatPct: 40 })
    expect(s.profileGap).toEqual({ dormant: 143, recent: 5 })
  })

  it('takes payout speed from the latest week that has a figure, and counts real disputes this week', async () => {
    const s = await load()
    expect(s.payout).toMatchObject({ weekStart: '2026-12-14', medianHours: 5, p90Hours: 30, within24hPct: 75 })
    expect(s.disputesThisWeek).toBe(1)
  })

  const step = (due_at: string, done_at: string | null, tournament_id = 't20') => ({ tournament_id, due_at, done_at })

  it('measures the promo habit: steps done on their day, and early sign-ups', async () => {
    const s = await load({
      ...seeded(),
      tournaments: [
        { id: 't20', is_test: false, status: 'completed', created_at: '2026-12-01T00:00:00Z', registration_start: '2026-12-14T08:00:00Z' },
        { id: 'test', is_test: true, status: 'completed', created_at: '2026-12-01T00:00:00Z', registration_start: '2026-12-14T08:00:00Z' },
      ],
      tournament_promo_steps: [
        step('2026-12-14T08:00:00Z', '2026-12-14T20:00:00Z'), // same day: on time
        step('2026-12-15T08:00:00Z', '2026-12-16T08:00:00Z'), // a day late
        step('2026-12-16T08:00:00Z', null), // never done
        step('2026-12-30T08:00:00Z', null), // due today: not judged yet
        step('2026-12-14T08:00:00Z', null, 'test'),
      ],
      tournament_registrations: [
        { tournament_id: 't20', payment_status: 'paid', registered_at: '2026-12-15T10:00:00Z' },
        { tournament_id: 't20', payment_status: 'paid', registered_at: '2026-12-17T10:00:00Z' },
        { tournament_id: 't20', payment_status: 'pending', registered_at: '2026-12-14T10:00:00Z' },
      ],
      sx_coin_transactions: [{ id: 'a', source: 'payout_make_good' }, { id: 'b', source: 'purchase' }],
    })
    expect(s.promo).toEqual({ dueSteps: 3, onTimePct: 33.3 })
    expect(s.cups.find((c) => c.id === 't20')!.first48h).toBe(1)
    expect(s.cups.find((c) => c.id === 't10')!.first48h).toBeNull()
    expect(s.makeGoods).toBe(1)
  })

  it('counts the last 8 finished weeks with no cup announced', async () => {
    const announced = (registration_start: string) => ({ id: registration_start, is_test: false, status: 'completed', created_at: registration_start, registration_start })
    const s = await load({ tournaments: [announced('2026-12-22T08:00:00Z'), announced('2026-12-08T08:00:00Z')] })
    expect(s.weeksWithoutCup).toBe(6)
  })

  it('warns when no cup has started in more than 7 days', async () => {
    expect((await load()).cadence).toEqual({ daysSinceLastCup: 10, overdue: true })
    const onDaySeven = { ...seeded(), v_cup_cadence: [{ tournament_id: 't', title: 'x', tournament_start: '2026-12-23T10:00:00Z', days_since_start: 7 }] }
    expect((await load(onDaySeven)).cadence).toEqual({ daysSinceLastCup: 7, overdue: false })
  })

  it('gives no percentage instead of dividing by zero when there is no data', async () => {
    const s = await load({})
    expect(s.thisWeek).toMatchObject({ playingActive: 0, signups: 0, enteredWithin7dPct: null })
    expect(s.funnel).toMatchObject({ confirmedPct: null, profileCompletedPct: null, enteredPct: null })
    expect(s.retention.repeatPct).toBeNull()
    expect(s.avgEntrants).toBeNull()
    expect(s.payout).toBeNull()
    expect(s.cadence).toEqual({ daysSinceLastCup: null, overdue: false })
    expect(s.eventsSince).toBeNull()
    expect(s.promo).toEqual({ dueSteps: 0, onTimePct: null })
    expect(s.makeGoods).toBe(0)
  })

  it('fails loudly when a view cannot be read, rather than showing zeros', async () => {
    const chain: Record<string, unknown> = {
      then: (resolve: (v: unknown) => unknown) => resolve({ data: null, count: null, error: { message: 'permission denied' } }),
    }
    for (const m of ['select', 'eq', 'gte', 'in', 'order', 'limit']) chain[m] = () => chain
    await expect(loadGrowth({ from: () => chain } as never, NOW)).rejects.toThrow('permission denied')
  })
})

describe('/admin/growth', () => {
  let Page: () => Promise<React.ReactElement>
  beforeAll(async () => {
    Page = (await import('@/app/[locale]/admin/growth/page')).default
  }, 60_000)
  const html = async () => renderToStaticMarkup(createElement(Fragment, null, await Page()))

  it('checks for an admin before creating the service-role client', async () => {
    calls.length = 0
    tables = {}
    await Page()
    expect(calls).toEqual(['requireAdmin', 'adminClient'])
  })

  it('shows the strict active count as the target, targets and the payout footnote', async () => {
    tables = seeded()
    const out = await html()
    for (const text of ['Playing active', 'target metric', 'Entered active', 'from events (since collection began',
      'Test cups can’t be excluded from payout figures', 'Target 45%', 'Cup 20']) {
      expect(out).toContain(text)
    }
  })

  it('has an empty state for every section without data', async () => {
    tables = {}
    const out = await html()
    expect(out).toContain('No sign-up events have been collected yet')
    expect(out).not.toContain('since no event yet')
    for (const text of ['No sign-ups in this window', 'No cups have started yet', 'No players yet', 'No payout requests yet']) {
      expect(out).toContain(text)
    }
    expect(out).not.toContain('since no event yet')
  })

  it('says on screen what the sign-up figures count', async () => {
    tables = seeded()
    const out = await html()
    expect(out).toContain('New sign-ups</dt>')
    expect(out).toContain('Accounts that confirmed their email')
    expect(out).toContain('Entered within 7 days</dt>')
    expect(out).toContain('including fee-waived ones')
  })

  it('is in the nav for admins only', () => {
    const growth = { label: 'Growth', href: '/admin/growth', adminOnly: true }
    expect(visibleNav(ADMIN_NAV, true)).toContainEqual(growth)
    expect(visibleNav(ADMIN_NAV, false)).not.toContainEqual(growth)
  })
})
