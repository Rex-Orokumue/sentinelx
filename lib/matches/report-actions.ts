'use server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireStaff } from '@/lib/admin/auth'
import { blockPlayer } from '@/lib/messages/service'

const REASONS = ['harassment', 'spam', 'inappropriate', 'other'] as const

export type SafetyErrorCode = 'login_required' | 'not_participant' | 'bad_reason' | 'already_reported' | 'failed'
export type SafetyState = { errorCode?: SafetyErrorCode; success?: boolean } | undefined
export type ResolveState = { error?: string; success?: boolean } | undefined

const uuid = z.string().uuid()

type Admin = ReturnType<typeof createAdminClient>
type Squad = { captain_id: string } | { captain_id: string }[] | null
const captainOf = (s: Squad) => (Array.isArray(s) ? s[0] : s)?.captain_id ?? null

// The caller and the person they are playing, worked out from the match itself
// so a form can never name someone else.
async function participantAndOpponent(
  formData: FormData,
): Promise<{ errorCode: SafetyErrorCode } | { admin: Admin; userId: string; matchId: string; opponentId: string }> {
  const {
    data: { user },
  } = await createClient().auth.getUser()
  if (!user) return { errorCode: 'login_required' }
  const matchId = uuid.safeParse(formData.get('matchId'))
  if (!matchId.success) return { errorCode: 'failed' }

  const admin = createAdminClient()
  const { data } = await admin
    .from('matches')
    .select(
      'player_a_id, player_b_id, team_a_id, team_b_id, ' +
        'team_a:squads!matches_team_a_id_fkey(captain_id), team_b:squads!matches_team_b_id_fkey(captain_id)',
    )
    .eq('id', matchId.data)
    .maybeSingle()
  const m = data as unknown as {
    player_a_id: string | null
    player_b_id: string | null
    team_a_id: string | null
    team_b_id: string | null
    team_a: Squad
    team_b: Squad
  } | null
  if (!m) return { errorCode: 'not_participant' }

  let side: 'a' | 'b' | null = user.id === m.player_a_id ? 'a' : user.id === m.player_b_id ? 'b' : null
  if (!side && (m.team_a_id || m.team_b_id)) {
    const { data: rows } = await admin
      .from('squad_members')
      .select('squad_id')
      .in('squad_id', [m.team_a_id, m.team_b_id].filter((id): id is string => !!id))
      .eq('player_id', user.id)
    const mine = (rows ?? [])[0]?.squad_id
    side = mine ? (mine === m.team_a_id ? 'a' : 'b') : null
  }
  const opponentId =
    side === 'a' ? (m.player_b_id ?? captainOf(m.team_b)) : side === 'b' ? (m.player_a_id ?? captainOf(m.team_a)) : null
  if (!side || !opponentId) return { errorCode: 'not_participant' }
  return { admin, userId: user.id, matchId: matchId.data, opponentId }
}

export async function reportOpponent(_prev: SafetyState, formData: FormData): Promise<SafetyState> {
  const who = await participantAndOpponent(formData)
  if ('errorCode' in who) return who
  const reason = z.enum(REASONS).safeParse(formData.get('reasonCode'))
  if (!reason.success) return { errorCode: 'bad_reason' }
  const note = String(formData.get('note') ?? '').trim().slice(0, 500)

  const { error } = await who.admin.from('match_reports').insert({
    match_id: who.matchId,
    reporter_id: who.userId,
    reported_id: who.opponentId,
    reason_code: reason.data,
    note: note || null,
  })
  // match_reports_one_open: one open report per reporter per match.
  if (error) return { errorCode: error.code === '23505' ? 'already_reported' : 'failed' }
  return { success: true }
}

export async function blockOpponent(_prev: SafetyState, formData: FormData): Promise<SafetyState> {
  const who = await participantAndOpponent(formData)
  if ('errorCode' in who) return who
  // The same block as in direct messages, including removing follows.
  const result = await blockPlayer({ supabase: createClient(), admin: who.admin, userId: who.userId }, who.opponentId)
  if (!result.ok) return { errorCode: 'failed' }
  revalidatePath(`/matches/${who.matchId}`)
  revalidatePath('/dashboard/matches')
  return { success: true }
}

export async function resolveMatchReport(_prev: ResolveState, formData: FormData): Promise<ResolveState> {
  const staff = await requireStaff()
  const id = uuid.safeParse(formData.get('reportId'))
  if (!id.success) return { error: 'Missing report.' }
  const note = String(formData.get('note') ?? '').trim().slice(0, 500)
  if (!note) return { error: 'Add a note saying what you did.' }

  const { data, error } = await createAdminClient()
    .from('match_reports')
    .update({ resolved_at: new Date().toISOString(), resolved_by: staff.userId, resolution_note: note })
    .eq('id', id.data)
    .is('resolved_at', null)
    .select('match_id')
  if (error || !data?.length) return { error: 'Could not resolve the report. It may already be resolved.' }
  revalidatePath(`/admin/matches/${data[0].match_id}/review`)
  return { success: true }
}
