import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/types'
import { PLATFORM_TIMEZONE } from '@/lib/time/zone'

// Baselines and targets from §1 of the rebuild plan.
export const GROWTH_TARGETS = {
  weeklySignups: { baseline: 6, target: 20 },
  enteredWithin7dPct: { baseline: 58, target: 70 },
  repeatPct: { baseline: 36, target: 45 },
  entrantsPerCup: { baseline: 18.5, target: 24 },
  payoutWithin24hPct: { baseline: null, target: 100 },
} as const

const FUNNEL_WEEKS = 4
const CUPS_SHOWN = 8
const CADENCE_WARNING_DAYS = 7

export type GrowthCup = {
  id: string
  title: string
  startsAt: string | null
  entrants: number
  maxPlayers: number | null
  fillPct: number | null
  returningPct: number | null
}

export type GrowthSnapshot = {
  weekStart: string
  eventsSince: string | null
  thisWeek: {
    playingActive: number
    enteredActive: number
    signups: number
    signupsLastWeek: number
    enteredWithin7dPct: number | null
  }
  funnel: {
    from: string
    signupStarts: number
    confirmed: number
    profileCompleted: number
    enteredWithin7d: number
    confirmedPct: number | null
    profileCompletedPct: number | null
    enteredPct: number | null
  }
  cups: GrowthCup[]
  avgEntrants: number | null
  retention: { never: number; one: number; two: number; three: number; fourPlus: number; repeatPct: number | null }
  profileGap: { dormant: number; recent: number }
  payout: {
    weekStart: string
    requests: number
    medianHours: number | null
    p90Hours: number | null
    within24h: number
    within24hPct: number
  } | null
  hasPayoutRequests: boolean
  disputesThisWeek: number
  agreement: {
    weekStart: string
    fixtures: number
    agreed: number
    agreedPct: number | null
    medianHoursToAgree: number | null
    checkinInWindowPct: number | null
    noShowAgreedPct: number | null
    noShowUnagreedPct: number | null
    suggestionSets: number
    acceptedSets: number
  } | null
  cadence: { daysSinceLastCup: number | null; overdue: boolean }
  running: CupRunning[]
}

export type CupRunning = {
  id: string
  title: string
  overrunDays: number | null
  fixtures: number
  playedInTimePct: number | null
  noShowPct: number | null
  proposalsConfirmed: number
  proposalsOverridden: number
  hoursToResolve: number | null
  asked: number
  confirmedPct: number | null
  released: number
  refilled: number
  offers: number
}

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : null)
const sum = <T>(rows: T[], value: (row: T) => number | null) => rows.reduce((total, row) => total + (value(row) ?? 0), 0)
// Dates are yyyy-mm-dd strings, which sort and compare correctly as text.
const lagosDay = (at: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: PLATFORM_TIMEZONE }).format(at)
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const mondayOf = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7))

// A failed read must not look like a quiet week.
async function read<R extends { error: { message: string } | null }>(query: PromiseLike<R>): Promise<R> {
  const result = await query
  if (result.error) throw new Error(result.error.message)
  return result
}

export async function loadGrowth(admin: SupabaseClient<Database>, now = new Date()): Promise<GrowthSnapshot> {
  const today = lagosDay(now)
  const weekStart = mondayOf(today)
  const funnelFrom = addDays(weekStart, -7 * (FUNNEL_WEEKS - 1))

  const [active, funnel, firstEvent, cups, repeat, gap, payout, disputes, cadence, agreements, running] = await Promise.all([
    read(admin.from('v_weekly_active_players').select('*').eq('week_start', weekStart)),
    read(admin.from('v_signup_funnel_weekly').select('*').order('week_start', { ascending: false }).limit(12)),
    read(admin.from('analytics_events').select('created_at').order('created_at', { ascending: true }).limit(1)),
    read(admin.from('v_cup_fill').select('*').order('tournament_start', { ascending: false }).limit(CUPS_SHOWN)),
    read(admin.from('v_repeat_play').select('*')),
    read(admin.from('v_profile_completion_gap').select('*')),
    read(admin.from('v_payout_sla').select('*').order('week_start', { ascending: false }).limit(12)),
    read(
      admin
        .from('matches')
        .select('id, tournaments!inner(is_test)', { count: 'exact', head: true })
        .eq('tournaments.is_test', false)
        // Lagos is UTC+1 all year.
        .gte('disputed_at', new Date(`${weekStart}T00:00:00+01:00`).toISOString()),
    ),
    read(admin.from('v_cup_cadence').select('*').order('tournament_start', { ascending: false }).limit(CUPS_SHOWN)),
    read(
      admin
        .from('v_fixture_agreement_weekly')
        .select('*')
        .lte('week_start', weekStart)
        .order('week_start', { ascending: false })
        .limit(12),
    ),
    read(admin.from('v_cup_running').select('*').order('tournament_start', { ascending: false }).limit(CUPS_SHOWN)),
  ])

  const weeks = [...(funnel.data ?? [])].sort((a, b) => String(b.week_start).localeCompare(String(a.week_start)))
  const week = (start: string) => weeks.find((w) => w.week_start === start)
  // A week's 7-day entry window closes 14 days after it starts.
  const settled = weeks.filter((w) => String(w.week_start) <= addDays(today, -14)).slice(0, FUNNEL_WEEKS)
  const recent = weeks.filter((w) => String(w.week_start) >= funnelFrom)

  const first = firstEvent.data?.[0]?.created_at
  const eventsSince = first ? lagosDay(new Date(first)) : null
  const signupStarts = sum(recent, (w) => w.signup_starts)
  const confirmed = sum(recent, (w) => w.confirmed)
  const profileCompleted = sum(recent, (w) => w.profile_completed)
  const enteredWithin7d = sum(recent, (w) => w.entered_within_7d)

  const cupRows: GrowthCup[] = [...(cups.data ?? [])]
    .sort((a, b) => String(b.tournament_start).localeCompare(String(a.tournament_start)))
    .map((c) => ({
      id: c.tournament_id ?? '',
      title: c.title ?? 'Untitled cup',
      startsAt: c.tournament_start,
      entrants: c.entrants ?? 0,
      maxPlayers: c.max_players,
      fillPct: c.fill_pct,
      returningPct: c.returning_pct,
    }))

  const players = (match: (cupsEntered: number) => boolean) =>
    sum((repeat.data ?? []).filter((r) => match(r.cups_entered ?? 0)), (r) => r.players)
  const entered = players((n) => n >= 1)

  const payoutRows = [...(payout.data ?? [])].sort((a, b) => String(b.week_start).localeCompare(String(a.week_start)))
  const latestPayout = payoutRows.find((r) => r.pct_within_24h !== null)

  const agreementRow = [...(agreements.data ?? [])].sort((a, b) => String(b.week_start).localeCompare(String(a.week_start)))[0]

  const sinceStart = (cadence.data ?? []).map((r) => r.days_since_start).filter((d): d is number => d !== null)
  const daysSinceLastCup = sinceStart.length ? Math.min(...sinceStart) : null

  return {
    weekStart,
    eventsSince,
    thisWeek: {
      playingActive: active.data?.[0]?.playing_active ?? 0,
      enteredActive: active.data?.[0]?.entered_active ?? 0,
      signups: week(weekStart)?.confirmed ?? 0,
      signupsLastWeek: week(addDays(weekStart, -7))?.confirmed ?? 0,
      enteredWithin7dPct: pct(sum(settled, (w) => w.entered_within_7d), sum(settled, (w) => w.confirmed)),
    },
    funnel: {
      from: funnelFrom,
      signupStarts,
      confirmed,
      profileCompleted,
      enteredWithin7d,
      // Only comparable once events cover the whole window.
      confirmedPct: eventsSince !== null && eventsSince <= funnelFrom ? pct(confirmed, signupStarts) : null,
      profileCompletedPct: pct(profileCompleted, confirmed),
      enteredPct: pct(enteredWithin7d, confirmed),
    },
    cups: cupRows,
    avgEntrants: cupRows.length ? Math.round((sum(cupRows, (c) => c.entrants) / cupRows.length) * 10) / 10 : null,
    retention: {
      never: players((n) => n === 0),
      one: players((n) => n === 1),
      two: players((n) => n === 2),
      three: players((n) => n === 3),
      fourPlus: players((n) => n >= 4),
      repeatPct: pct(players((n) => n >= 2), entered),
    },
    profileGap: { dormant: gap.data?.[0]?.dormant ?? 0, recent: gap.data?.[0]?.recent ?? 0 },
    payout: latestPayout
      ? {
          weekStart: latestPayout.week_start ?? '',
          requests: latestPayout.requests ?? 0,
          medianHours: latestPayout.median_hours,
          p90Hours: latestPayout.p90_hours,
          within24h: latestPayout.within_24h ?? 0,
          within24hPct: latestPayout.pct_within_24h as number,
        }
      : null,
    hasPayoutRequests: payoutRows.length > 0,
    disputesThisWeek: disputes.count ?? 0,
    agreement: agreementRow
      ? {
          weekStart: agreementRow.week_start ?? '',
          fixtures: agreementRow.fixtures ?? 0,
          agreed: agreementRow.agreed ?? 0,
          agreedPct: agreementRow.agreed_pct,
          medianHoursToAgree: agreementRow.median_hours_to_agree,
          checkinInWindowPct: agreementRow.checkin_in_window_pct,
          noShowAgreedPct: agreementRow.noshow_agreed_pct,
          noShowUnagreedPct: agreementRow.noshow_unagreed_pct,
          suggestionSets: agreementRow.suggestion_sets ?? 0,
          acceptedSets: agreementRow.accepted_sets ?? 0,
        }
      : null,
    cadence: { daysSinceLastCup, overdue: daysSinceLastCup !== null && daysSinceLastCup > CADENCE_WARNING_DAYS },
    running: [...(running.data ?? [])]
      .sort((a, b) => String(b.tournament_start).localeCompare(String(a.tournament_start)))
      .map((r) => ({
        id: r.tournament_id ?? '',
        title: r.title ?? 'Untitled cup',
        overrunDays: r.overrun_days,
        fixtures: r.fixtures ?? 0,
        playedInTimePct: r.played_in_time_pct,
        noShowPct: r.noshow_pct,
        proposalsConfirmed: r.proposals_confirmed ?? 0,
        proposalsOverridden: r.proposals_overridden ?? 0,
        hoursToResolve: r.hours_to_resolve,
        asked: r.asked ?? 0,
        confirmedPct: r.confirmed_pct,
        released: r.released ?? 0,
        refilled: r.refilled ?? 0,
        offers: r.offers ?? 0,
      })),
  }
}
