import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database, Json } from '@/lib/supabase/types'
import type { createAdminClient } from '@/lib/supabase/admin'
import { isMatchParticipant } from './participant'
import { sideName, type ProfileRef, type SquadRef } from './sides'
import { matchWindow, validateSlots } from './scheduling'
import { claimNotification } from '@/lib/notifications/claim'
import { notifyBoth } from '@/lib/notifications/send'
import { proposalKey, agreedKey } from '@/lib/notifications/keys'
import { formatDateTime } from '@/lib/format'
import { SITE_URL } from '@/lib/seo/site'

type Admin = ReturnType<typeof createAdminClient>
type Client = SupabaseClient<Database>

const RPC_ERRORS = [
  'not_found',
  'not_participant',
  'not_captain',
  'not_schedulable',
  'locked',
  'limit_reached',
  'bad_slots',
  'not_pending',
  'expired',
  'own_proposal',
] as const

export type SchedulingErrorCode = (typeof RPC_ERRORS)[number] | 'failed'
export type SchedulingResult = { ok: true } | { ok: false; errorCode: SchedulingErrorCode }

const fail = (errorCode: SchedulingErrorCode): SchedulingResult => ({ ok: false, errorCode })

// The database function's verdict. Anything unrecognised (including a database
// error) becomes 'failed', so no internal detail reaches the player.
function verdict(data: Json | null, error: unknown): { ok: true; row: Record<string, Json | undefined> } | { ok: false; errorCode: SchedulingErrorCode } {
  if (error || !data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, errorCode: 'failed' }
  if (data.status === 'ok') return { ok: true, row: data }
  const known = RPC_ERRORS.find((e) => e === data.status)
  return { ok: false, errorCode: known ?? 'failed' }
}

type MatchRow = {
  id: string
  status: string
  scheduled_at: string | null
  play_by?: string | null
  player_a_id: string | null
  player_b_id: string | null
  team_a_id: string | null
  team_b_id: string | null
  player_a: ProfileRef
  player_b: ProfileRef
  team_a: SquadRef
  team_b: SquadRef
  tournament: { title: string; round_gap_days: number } | { title: string; round_gap_days: number }[] | null
}

function one<T>(v: T | T[] | null | undefined): T | null {
  return Array.isArray(v) ? v[0] ?? null : v ?? null
}

async function loadActor(
  supabase: Client,
  userId: string,
  matchId: string,
): Promise<{ ok: true; match: MatchRow; side: 'a' | 'b' } | { ok: false; errorCode: SchedulingErrorCode }> {
  const { data } = await supabase
    .from('matches')
    .select(
      'id, status, scheduled_at, play_by, player_a_id, player_b_id, team_a_id, team_b_id, ' +
        'player_a:profiles!matches_player_a_id_fkey(username, display_name), ' +
        'player_b:profiles!matches_player_b_id_fkey(username, display_name), ' +
        'team_a:squads!matches_team_a_id_fkey(name, captain_id), ' +
        'team_b:squads!matches_team_b_id_fkey(name, captain_id), ' +
        'tournament:tournaments(title, round_gap_days)',
    )
    .eq('id', matchId)
    .maybeSingle()
  const match = data as unknown as MatchRow | null
  if (!match) return { ok: false, errorCode: 'not_found' }
  if (!(await isMatchParticipant(supabase as never, userId, match))) return { ok: false, errorCode: 'not_participant' }
  if (match.player_a_id === userId) return { ok: true, match, side: 'a' }
  if (match.player_b_id === userId) return { ok: true, match, side: 'b' }
  if (one(match.team_a)?.captain_id === userId) return { ok: true, match, side: 'a' }
  if (one(match.team_b)?.captain_id === userId) return { ok: true, match, side: 'b' }
  return { ok: false, errorCode: 'not_captain' }
}

// Who hears about something `side` did: the other player, or their captain.
function otherContact(match: MatchRow, side: 'a' | 'b'): string | null {
  return side === 'a'
    ? match.player_b_id ?? one(match.team_b)?.captain_id ?? null
    : match.player_a_id ?? one(match.team_a)?.captain_id ?? null
}

function nameOfSide(match: MatchRow, side: 'a' | 'b'): string {
  return side === 'a' ? sideName(match.player_a, match.team_a, 'Player') : sideName(match.player_b, match.team_b, 'Player')
}

const matchUrl = (id: string) => `${SITE_URL}/matches/${id}`

export async function performProposeTimes(
  supabase: Client,
  admin: Admin,
  userId: string,
  matchId: string,
  slots: string[],
): Promise<SchedulingResult> {
  const actor = await loadActor(supabase, userId, matchId)
  if (!actor.ok) return fail(actor.errorCode)
  const { match, side } = actor
  const tournament = one(match.tournament)
  if (!tournament || !match.scheduled_at || (match.status !== 'scheduled' && match.status !== 'live')) {
    return fail('not_schedulable')
  }
  const window = matchWindow({ scheduledAt: match.scheduled_at, roundGapDays: tournament.round_gap_days, playBy: match.play_by })
  const checked = validateSlots(slots, window, new Date())
  if (!checked.ok) return fail('bad_slots')

  const { data, error } = await admin.rpc('propose_match_times', { p_match: matchId, p_actor: userId, p_slots: checked.slots })
  const result = verdict(data, error)
  if (!result.ok) return fail(result.errorCode)

  const other = otherContact(match, side)
  if (other && (await claimNotification(admin, { playerId: other, type: 'fixture_assigned', key: proposalKey(String(result.row.set_id), other) }))) {
    await notifyBoth(
      other,
      { type: 'match_time_proposed', fromName: nameOfSide(match, side), tournament: tournament.title },
      'match_time_proposed',
      { link: matchUrl(matchId) },
    )
  }
  return { ok: true }
}

export async function performRespond(
  supabase: Client,
  admin: Admin,
  userId: string,
  matchId: string,
  proposalId: string,
  action: 'accept' | 'decline',
): Promise<SchedulingResult> {
  const actor = await loadActor(supabase, userId, matchId)
  if (!actor.ok) return fail(actor.errorCode)
  const { match, side } = actor

  const { data, error } = await admin.rpc('respond_match_time', {
    p_match: matchId,
    p_actor: userId,
    p_proposal: proposalId,
    p_action: action,
  })
  const result = verdict(data, error)
  if (!result.ok) return fail(result.errorCode)

  const proposer = typeof result.row.proposed_by === 'string' ? result.row.proposed_by : null
  if (action === 'accept' && proposer && (await claimNotification(admin, { playerId: proposer, type: 'fixture_assigned', key: agreedKey(proposalId, proposer) }))) {
    await notifyBoth(
      proposer,
      {
        type: 'match_time_agreed',
        opponent: nameOfSide(match, side),
        tournament: one(match.tournament)?.title ?? 'the tournament',
        when: formatDateTime(String(result.row.agreed_at)) ?? '',
      },
      'match_time_agreed',
      { link: matchUrl(matchId) },
    )
  }
  return { ok: true }
}

export async function performWithdraw(
  supabase: Client,
  admin: Admin,
  userId: string,
  matchId: string,
): Promise<SchedulingResult> {
  const actor = await loadActor(supabase, userId, matchId)
  if (!actor.ok) return fail(actor.errorCode)
  const { data, error } = await admin.rpc('withdraw_match_times', { p_match: matchId, p_actor: userId })
  const result = verdict(data, error)
  return result.ok ? { ok: true } : fail(result.errorCode)
}
