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

import { loadGrowth, tournamentDataIssues } from './growth'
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
  v_fixture_agreement_weekly: [
    { week_start: '2026-12-21', fixtures: 16, agreed: 12, agreed_pct: 75, median_hours_to_agree: 5.5, checkin_in_window_pct: 66.7, noshow_agreed_pct: 8, noshow_unagreed_pct: 25, suggestion_sets: 20, accepted_sets: 12 },
    { week_start: '2027-01-04', fixtures: 4, agreed: 0, agreed_pct: 0, median_hours_to_agree: null, checkin_in_window_pct: null, noshow_agreed_pct: null, noshow_unagreed_pct: null, suggestion_sets: 0, accepted_sets: 0 },
  ],
  v_cup_running: [
    { tournament_id: 't3', title: 'Cup 3', tournament_start: '2026-12-03T10:00:00Z', overrun_days: 2, fixtures: 10, played_in_time_pct: 80, noshow_pct: 20, proposals_confirmed: 3, proposals_overridden: 1, hours_to_resolve: 6, asked: 12, confirmed_pct: 75, released: 3, refilled: 2, offers: 3 },
    { tournament_id: 't20', title: 'Cup 20', tournament_start: '2026-12-20T10:00:00Z', overrun_days: null, fixtures: 0, played_in_time_pct: null, noshow_pct: null, proposals_confirmed: 0, proposals_overridden: 0, hours_to_resolve: null, asked: 0, confirmed_pct: null, released: 0, refilled: 0, offers: 0 },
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
    // The funnel reads the same finished weeks as the "entered within 7 days" card, and shows newer weeks apart.
    expect(s.funnel).toMatchObject({ from: '2026-11-30', to: '2026-12-20', weeks: 3, signupStarts: 0, confirmed: 26, profileCompleted: 21, enteredWithin7d: 16 })
    expect(s.funnel.stillOpen).toEqual({ confirmed: 7, entered: 1 })
    expect(s.funnel.enteredPct).toBe(s.thisWeek.enteredWithin7dPct)
    expect(s.eventsSince).toBe('2026-12-22')
    // Events started after the window began, so starts to confirmed is not comparable yet.
    expect(s.funnel.confirmedPct).toBeNull()
  })

  it('returns the totals row, or null when the view has no row', async () => {
    const withTotals = { ...seeded(), v_user_totals: [{ registered: 250, confirmed: 210, profile_completed: 190, entered_any: 120, active_7d: 40 }] }
    expect((await load(withTotals)).totals).toEqual({ registered: 250, confirmed: 210, profileCompleted: 190, enteredAny: 120, active7d: 40 })
    expect((await load()).totals).toBeNull()
  })

  it('gives a chronological 12-week series and marks weeks that are not settled', async () => {
    const { series } = await load()
    expect(series.map((p) => p.weekStart)).toEqual(['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28'])
    expect(series.map((p) => p.settled)).toEqual([true, true, true, false, false])
  })

  it('still loads the page when the totals view does not exist yet', async () => {
    const real = fakeSupabase(seeded()).client
    const client = { from: (t: string) => (t === 'v_user_totals' ? { select: () => ({ limit: () => Promise.resolve({ data: null, error: { message: 'relation does not exist' } }) }) } : real.from(t)) }
    expect((await loadGrowth(client as never, NOW)).totals).toBeNull()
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

  it('reports agreement for the latest week up to this one that has fixtures', async () => {
    expect((await load()).agreement).toEqual({
      weekStart: '2026-12-21', fixtures: 16, agreed: 12, agreedPct: 75, medianHoursToAgree: 5.5,
      checkinInWindowPct: 66.7, noShowAgreedPct: 8, noShowUnagreedPct: 25, suggestionSets: 20, acceptedSets: 12,
    })
    expect((await load({})).agreement).toBeNull()
  })

  it('reports how each cup ran, newest first', async () => {
    const running = (await load()).running
    expect(running.map((r) => r.id)).toEqual(['t20', 't3'])
    expect(running[1]).toEqual({
      id: 't3', title: 'Cup 3', overrunDays: 2, fixtures: 10, playedInTimePct: 80, noShowPct: 20,
      proposalsConfirmed: 3, proposalsOverridden: 1, hoursToResolve: 6, asked: 12, confirmedPct: 75,
      released: 3, refilled: 2, offers: 3,
    })
    expect((await load({})).running).toEqual([])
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
    for (const m of ['select', 'eq', 'gte', 'lte', 'in', 'order', 'limit']) chain[m] = () => chain
    await expect(loadGrowth({ from: () => chain } as never, NOW)).rejects.toThrow('permission denied')
  })
})

describe('tournamentDataIssues', () => {
  const t = (id: string, status: string, tournament_start: string | null) => ({ id, title: `Cup ${id}`, status, tournament_start })
  const issues = (rows: ReturnType<typeof t>[]) => tournamentDataIssues(rows, NOW).map((i) => `${i.id}: ${i.problem}`)

  it('catches a completed cup dated a year ahead', () => {
    expect(issues([t('a', 'completed', '2027-12-20T00:00:00Z')])).toEqual(['a: Marked completed but starts on 2027-12-20, in the future. Check the year.'])
  })
  it('catches a far-future open cup, an implausibly old date and a missing date', () => {
    expect(issues([t('b', 'registration_open', '2027-06-01T00:00:00Z')])[0]).toContain('more than 60 days away')
    expect(issues([t('c', 'completed', '2002-12-20T00:00:00Z')])[0]).toContain('before 2024')
    expect(issues([t('d', 'completed', null)])[0]).toContain('no start date')
  })
  it('catches a stale status only after a week has passed', () => {
    expect(issues([t('e', 'registration_open', '2026-12-25T00:00:00Z')])).toHaveLength(0)
    expect(issues([t('f', 'registration_open', '2026-09-27T00:00:00Z')])[0]).toContain('Update its status')
  })
  it('leaves drafts, cancelled cups and healthy cups alone', () => {
    expect(issues([t('g', 'draft', null), t('h', 'cancelled', '2030-01-01T00:00:00Z'), t('i', 'completed', '2026-12-20T00:00:00Z'), t('j', 'registration_open', '2027-01-10T00:00:00Z')])).toEqual([])
  })
  it('appears on the page only when there is something to fix', async () => {
    const load2 = (rows: Record<string, unknown>[]) => loadGrowth(fakeSupabase({ tournaments: rows }).client as never, NOW)
    expect((await load2([])).dataIssues).toEqual([])
    expect((await load2([t('a', 'completed', '2027-12-20T00:00:00Z')])).dataIssues).toHaveLength(1)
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
    for (const text of ['Playing active', 'target metric', 'Entered active', 'Counted from visit events, collected since',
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
    expect(out).toContain('Confirmed accounts created this week')
    expect(out).toContain('the share that entered a cup within 7 days')
    expect(out).toContain('the same weeks as the card above')
    expect(out).toContain('Still open, not counted above')
  })

  it('shows totals and a data-check row with a link to the cup editor', async () => {
    tables = {
      ...seeded(),
      v_user_totals: [{ registered: 250, confirmed: 210, profile_completed: 190, entered_any: 120, active_7d: 40 }],
      tournaments: [{ id: 'abc', title: 'Cup X', status: 'completed', tournament_start: '2027-12-20T00:00:00Z' }],
    }
    const out = await html()
    for (const text of ['Registered', '>250<', '84% of registered confirmed', 'Data checks', 'Cup X', '/admin/tournaments/abc/edit']) {
      expect(out).toContain(text)
    }
  })

  it('keeps the screen-reader table inside a wrapper so it cannot widen a phone screen', async () => {
    tables = seeded()
    const out = await html()
    expect(out).toContain('<div class="sr-only"><table>')
    expect(out).not.toContain('<table class="sr-only">')
  })

  it('is in the nav for admins only', () => {
    const growth = { label: 'Growth', href: '/admin/growth', adminOnly: true }
    expect(visibleNav(ADMIN_NAV, true)).toContainEqual(growth)
    expect(visibleNav(ADMIN_NAV, false)).not.toContainEqual(growth)
  })
})
