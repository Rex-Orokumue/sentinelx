import type { createAdminClient } from '@/lib/supabase/admin'
import { notifyBoth } from '@/lib/notifications/send'
import { claimNotification } from '@/lib/notifications/claim'
import { getStaffIds } from '@/lib/admin/staff'
import { SITE_URL } from '@/lib/seo/site'
import { PLATFORM_TIMEZONE } from '@/lib/time/zone'
import { canReportNoShow, effectiveDeadline } from './deadlines'

type Admin = ReturnType<typeof createAdminClient>
type Ctx = { admin: Admin; userId: string }
type Squad = { captain_id: string } | { captain_id: string }[] | null

const captainOf = (s: Squad) => (Array.isArray(s) ? s[0] : s)?.captain_id ?? null

export type NoShowState = {
  side: 'a' | 'b'
  /** Solo player, or the captain of a squad. */
  canAct: boolean
  open: boolean
  canReport: boolean
  alreadyReported: boolean
  /** A report naming this user's side. */
  reportedMe: 'unanswered' | 'answered' | null
  deadline: string | null
}

async function load(admin: Admin, userId: string, matchId: string) {
  const { data } = await admin
    .from('matches')
    .select(
      'status, agreed_at, play_by, scheduled_at, player_a_id, player_b_id, team_a_id, team_b_id, ' +
        'team_a:squads!matches_team_a_id_fkey(captain_id), team_b:squads!matches_team_b_id_fkey(captain_id), ' +
        'tournament:tournaments(title)',
    )
    .eq('id', matchId)
    .maybeSingle()
  const m = data as unknown as {
    status: string
    agreed_at: string | null
    play_by: string | null
    scheduled_at: string | null
    player_a_id: string | null
    player_b_id: string | null
    team_a_id: string | null
    team_b_id: string | null
    team_a: Squad
    team_b: Squad
    tournament: { title: string } | { title: string }[] | null
  } | null
  if (!m) return null

  const squadIds = [m.team_a_id, m.team_b_id].filter((id): id is string => !!id)
  const { data: members } = squadIds.length
    ? await admin.from('squad_members').select('squad_id, player_id').in('squad_id', squadIds)
    : { data: [] as { squad_id: string; player_id: string }[] }
  const sideOf = (playerId: string): 'a' | 'b' | null => {
    if (playerId === m.player_a_id) return 'a'
    if (playerId === m.player_b_id) return 'b'
    const squad = (members ?? []).find((r) => r.player_id === playerId)?.squad_id
    return squad ? (squad === m.team_a_id ? 'a' : 'b') : null
  }
  const side = sideOf(userId)
  if (!side) return null

  const captain = (s: 'a' | 'b') =>
    s === 'a' ? (m.player_a_id ?? captainOf(m.team_a)) : (m.player_b_id ?? captainOf(m.team_b))

  const [{ data: checkIns }, { data: reports }] = await Promise.all([
    admin.from('match_check_ins').select('player_id, checked_in_at').eq('match_id', matchId),
    admin.from('match_noshow_reports').select('reporter_id, reported_side, responded_at').eq('match_id', matchId),
  ])
  const snapshot = (checkIns ?? []).map((c) => ({
    playerId: c.player_id,
    side: sideOf(c.player_id),
    at: c.checked_in_at,
  }))
  const deadline = effectiveDeadline({ playBy: m.play_by, scheduledAt: m.scheduled_at })
  const open = m.status === 'scheduled' || m.status === 'live'
  const canAct = captain(side) === userId
  const alreadyReported = (reports ?? []).some((r) => r.reporter_id === userId)
  const against = (reports ?? []).filter((r) => r.reported_side === side)
  const eligible =
    open &&
    canAct &&
    !!captain(side === 'a' ? 'b' : 'a') &&
    canReportNoShow({
      reporterCheckedIn: snapshot.some((c) => c.playerId === userId),
      opponentCheckedIn: snapshot.some((c) => c.side && c.side !== side),
      agreedAt: m.agreed_at,
      deadline,
      now: new Date(),
    })

  const state: NoShowState = {
    side,
    canAct,
    open,
    canReport: eligible && !alreadyReported,
    alreadyReported,
    reportedMe: against.length === 0 ? null : against.some((r) => !r.responded_at) ? 'unanswered' : 'answered',
    deadline,
  }
  const title = (Array.isArray(m.tournament) ? m.tournament[0] : m.tournament)?.title ?? 'Sentinel X'
  return { state, snapshot, title, opponentId: captain(side === 'a' ? 'b' : 'a') }
}

export async function loadNoShowState(admin: Admin, userId: string, matchId: string): Promise<NoShowState | null> {
  return (await load(admin, userId, matchId))?.state ?? null
}

export type ReportResult =
  | { ok: true; existing: boolean }
  | { ok: false; code: 'not_participant' | 'not_captain' | 'match_closed' | 'not_eligible' | 'failed' }

// Records that the other side did not turn up. It never changes the match:
// staff decide, with the check-ins as they were at this moment.
export async function performReportNoShow({ admin, userId }: Ctx, matchId: string): Promise<ReportResult> {
  const found = await load(admin, userId, matchId)
  if (!found) return { ok: false, code: 'not_participant' }
  const { state, snapshot, title, opponentId } = found
  if (!state.canAct) return { ok: false, code: 'not_captain' }
  if (!state.open) return { ok: false, code: 'match_closed' }
  if (state.alreadyReported) return { ok: true, existing: true }
  if (!state.canReport || !opponentId) return { ok: false, code: 'not_eligible' }

  const { data: report, error } = await admin
    .from('match_noshow_reports')
    .insert({
      match_id: matchId,
      reporter_id: userId,
      reported_side: state.side === 'a' ? 'b' : 'a',
      check_in_snapshot: snapshot,
    })
    .select('id')
    .maybeSingle()
  if (error?.code === '23505') return { ok: true, existing: true }
  if (error || !report) return { ok: false, code: 'failed' }

  const link = `${SITE_URL}/matches/${matchId}`
  const when = state.deadline
    ? new Date(new Date(state.deadline).getTime() - 60_000).toLocaleString('en-GB', {
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: PLATFORM_TIMEZONE,
      })
    : ''
  if (await claimNotification(admin, { playerId: opponentId, type: 'fixture_reminder', key: `noshow_report:${report.id}:${opponentId}` })) {
    void notifyBoth(opponentId, { type: 'noshow_reported', tournament: title, when }, 'noshow_reported', { link })
  }

  const { data: names } = await admin.from('profiles').select('id, display_name, username').in('id', [userId, opponentId])
  const nameOf = (id: string) => {
    const p = (names ?? []).find((r) => r.id === id)
    return p?.display_name ?? p?.username ?? 'Player'
  }
  for (const staffId of await getStaffIds(admin)) {
    if (!(await claimNotification(admin, { playerId: staffId, type: 'fixture_reminder', key: `noshow_report:${report.id}:${staffId}` }))) continue
    void notifyBoth(
      staffId,
      { type: 'noshow_needs_decision', tournament: title, playerA: nameOf(userId), playerB: nameOf(opponentId) },
      'noshow_needs_decision',
      { link: `${SITE_URL}/admin/matches/${matchId}/review` },
    )
  }
  return { ok: true, existing: false }
}

export type RespondResult = { ok: true } | { ok: false; code: 'not_participant' | 'empty' | 'no_report' | 'failed' }

export async function performRespondToReport({ admin, userId }: Ctx, matchId: string, note: string): Promise<RespondResult> {
  const found = await load(admin, userId, matchId)
  if (!found || !found.state.canAct) return { ok: false, code: 'not_participant' }
  const text = note.trim().slice(0, 300)
  if (!text) return { ok: false, code: 'empty' }
  if (found.state.reportedMe !== 'unanswered') return { ok: false, code: 'no_report' }
  const { error } = await admin
    .from('match_noshow_reports')
    .update({ response_note: text, responded_at: new Date().toISOString() })
    .eq('match_id', matchId)
    .eq('reported_side', found.state.side)
    .is('responded_at', null)
  return error ? { ok: false, code: 'failed' } : { ok: true }
}
