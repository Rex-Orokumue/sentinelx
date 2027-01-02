import { createClient } from '@/lib/supabase/server'
import { sideName, type SquadRef } from '@/lib/matches/sides'
import { bucketReviewQueue, type ReviewMatchInput } from '@/lib/matches/review-queue'
import {
  exchangeListingNotification,
  resultNotification,
  withdrawalNotification,
  matchReportNotification,
  noShowReportNotification,
  noSubmissionNotification,
  sortByCreatedAtDesc,
  type AdminNotificationItem,
} from './notification-copy'

export type { AdminNotificationType, AdminNotificationItem } from './notification-copy'
export { countByHref } from './notification-copy'

type SupabaseClient = ReturnType<typeof createClient>
type ProfileRef = { username: string | null; display_name: string | null } | { username: string | null; display_name: string | null }[] | null

function nameOf(p: ProfileRef): string {
  const row = Array.isArray(p) ? p[0] ?? null : p
  return row?.display_name ?? row?.username ?? 'Player'
}

// `strict` makes a failed read throw instead of reading as an empty queue; the bell stays lenient.
function check(error: { message: string } | null, strict: boolean) {
  if (error && strict) throw new Error(`admin queue: ${error.message}`)
}

export async function fetchWithdrawalItems(supabase: SupabaseClient, strict = false): Promise<AdminNotificationItem[]> {
  type Row = { id: string; amount: number; requested_at: string; profiles: ProfileRef }

  const { data: w, error } = await supabase
    .from('withdrawal_requests')
    .select('id, amount, requested_at, profiles(username, display_name)')
    .eq('status', 'pending')
  check(error, strict)

  return ((w as Row[] | null) ?? []).map((row) =>
    withdrawalNotification({
      type: 'withdrawal_pending',
      username: nameOf(row.profiles),
      amount: row.amount,
      createdAt: row.requested_at,
    }),
  )
}

export async function fetchExchangeItems(supabase: SupabaseClient, strict = false): Promise<AdminNotificationItem[]> {
  type Row = {
    id: string
    title: string
    created_at: string
    seller: { username: string | null } | { username: string | null }[] | null
  }
  const { data, error } = await supabase
    .from('marketplace_listings')
    .select('id, title, created_at, seller:profiles!marketplace_listings_seller_id_fkey(username)')
    .eq('status', 'pending')
  check(error, strict)

  return ((data as unknown[] | null) ?? []).map((raw) => {
    const l = raw as Row
    const seller = Array.isArray(l.seller) ? l.seller[0] ?? null : l.seller
    return exchangeListingNotification({
      title: l.title,
      sellerName: seller?.username ?? 'seller',
      createdAt: l.created_at,
    })
  })
}

export async function fetchResultItems(supabase: SupabaseClient, strict = false): Promise<AdminNotificationItem[]> {
  type NameRef = ProfileRef
  type TournamentRef = { title: string } | { title: string }[] | null
  type Row = {
    id: string
    round: string
    status: string
    scheduled_at: string | null
    is_full_day: boolean
    noshow_flagged_at: string | null
    created_at: string
    player_a: NameRef
    player_b: NameRef
    team_a: SquadRef
    team_b: SquadRef
    tournament: TournamentRef
    match_results: { count: number }[]
  }

  const { data, error } = await supabase
    .from('matches')
    .select(
      'id, round, status, scheduled_at, is_full_day, noshow_flagged_at, created_at, ' +
        'player_a:profiles!matches_player_a_id_fkey(username, display_name), ' +
        'player_b:profiles!matches_player_b_id_fkey(username, display_name), ' +
        'team_a:squads!matches_team_a_id_fkey(id, name), ' +
        'team_b:squads!matches_team_b_id_fkey(id, name), ' +
        'tournament:tournaments(title), match_results(count)',
    )
    .in('status', ['scheduled', 'live', 'disputed'])
  check(error, strict)

  const rows = ((data as unknown[] | null) ?? []) as Row[]
  const createdAtById = new Map(rows.map((r) => [r.id, r.created_at]))

  const reviewInputs: ReviewMatchInput[] = rows.map((m) => {
    const t = Array.isArray(m.tournament) ? m.tournament[0] ?? null : m.tournament
    return {
      id: m.id,
      status: m.status,
      scheduledAt: m.scheduled_at,
      isFullDay: m.is_full_day,
      submissionCount: m.match_results?.[0]?.count ?? 0,
      hasMismatch: false, // this call site only counts for the notification bell, never displays the flag
      round: m.round,
      playerAName: sideName(m.player_a, m.team_a, 'Player'),
      playerBName: sideName(m.player_b, m.team_b, 'Player'),
      tournamentTitle: t?.title ?? 'Tournament',
      tournamentSlug: '',
      noshowFlaggedAt: m.noshow_flagged_at,
    }
  })

  const { needsReview, noSubmission, disputed } = bucketReviewQueue(reviewInputs, new Date())

  return [
    ...needsReview.map((m) =>
      resultNotification({
        type: 'result_needs_review',
        tournamentTitle: m.tournamentTitle,
        playerAName: m.playerAName,
        playerBName: m.playerBName,
        createdAt: createdAtById.get(m.id) ?? new Date().toISOString(),
      }),
    ),
    ...noSubmission.map((m) =>
      noSubmissionNotification({
        tournamentTitle: m.tournamentTitle,
        playerAName: m.playerAName,
        playerBName: m.playerBName,
        createdAt: createdAtById.get(m.id) ?? new Date().toISOString(),
      }),
    ),
    ...disputed.map((m) =>
      resultNotification({
        type: 'result_disputed',
        tournamentTitle: m.tournamentTitle,
        playerAName: m.playerAName,
        playerBName: m.playerBName,
        createdAt: createdAtById.get(m.id) ?? new Date().toISOString(),
      }),
    ),
  ]
}

async function fetchReportItems(supabase: SupabaseClient): Promise<AdminNotificationItem[]> {
  type Name = { username: string | null } | { username: string | null }[] | null
  const usernameOf = (n: Name) => (Array.isArray(n) ? n[0] : n)?.username ?? 'Player'
  const { data } = await supabase
    .from('match_reports')
    .select(
      'match_id, reason_code, created_at, ' +
        'reporter:profiles!match_reports_reporter_id_fkey(username), reported:profiles!match_reports_reported_id_fkey(username)',
    )
    .is('resolved_at', null)
  const rows = (data ?? []) as unknown as {
    match_id: string
    reason_code: string
    created_at: string
    reporter: Name
    reported: Name
  }[]
  return rows.map((r) =>
    matchReportNotification({
      matchId: r.match_id,
      reporterName: usernameOf(r.reporter),
      reportedName: usernameOf(r.reported),
      reasonCode: r.reason_code,
      createdAt: r.created_at,
    }),
  )
}

// Reports on matches that are still open. They leave the queue once the match is
// resolved, so there is nothing to tick off.
async function fetchNoShowItems(supabase: SupabaseClient): Promise<AdminNotificationItem[]> {
  const { data } = await supabase
    .from('match_noshow_reports')
    .select(
      'match_id, created_at, responded_at, reporter:profiles!match_noshow_reports_reporter_id_fkey(username), match:matches!inner(status)',
    )
    .in('match.status', ['scheduled', 'live'])
  const rows = (data ?? []) as unknown as {
    match_id: string
    created_at: string
    responded_at: string | null
    reporter: { username: string | null } | { username: string | null }[] | null
  }[]
  return rows.map((r) =>
    noShowReportNotification({
      matchId: r.match_id,
      reporterName: (Array.isArray(r.reporter) ? r.reporter[0] : r.reporter)?.username ?? 'Player',
      answered: !!r.responded_at,
      createdAt: r.created_at,
    }),
  )
}

export async function getAdminNotificationQueue(
  staffRole: 'admin' | 'moderator',
): Promise<AdminNotificationItem[]> {
  const supabase = createClient()

  const [exchangeItems, resultItems, withdrawalItems, reportItems, noShowItems] = await Promise.all([
    fetchExchangeItems(supabase),
    fetchResultItems(supabase),
    staffRole === 'admin' ? fetchWithdrawalItems(supabase) : Promise.resolve([]),
    fetchReportItems(supabase),
    fetchNoShowItems(supabase),
  ])

  return sortByCreatedAtDesc([...exchangeItems, ...resultItems, ...withdrawalItems, ...reportItems, ...noShowItems])
}
