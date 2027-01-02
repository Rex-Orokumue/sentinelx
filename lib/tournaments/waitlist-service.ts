import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/types'
import type { createAdminClient } from '@/lib/supabase/admin'
import { assertNotPendingDeletion } from '@/lib/settings/restriction'

type Admin = ReturnType<typeof createAdminClient>

export type WaitlistErrorCode =
  | 'needs_username' | 'tournament_not_found' | 'waitlist_not_open'
  | 'rules_agreement_required' | 'already_on_waitlist' | 'already_registered' | 'waitlist_failed'

export type WaitlistInput = { displayName: string; whatsapp: string; registrationDetails: Record<string, string>; agreedToRules: boolean }
export type WaitlistResult = { ok: false; errorCode: WaitlistErrorCode } | { ok: true; tournamentSlug: string }

// Extracted from lib/tournaments/waitlist-actions.ts's joinWaitlist().
export async function performJoinWaitlist(
  supabase: SupabaseClient<Database>,
  admin: Admin,
  userId: string,
  tournamentId: string,
  input: WaitlistInput,
): Promise<WaitlistResult> {
  const restricted = await assertNotPendingDeletion(admin, userId)
  if (restricted) return { ok: false, errorCode: 'waitlist_failed' }

  const { data: callerProfile } = await supabase.from('profiles').select('username').eq('id', userId).maybeSingle()
  if (!callerProfile?.username) return { ok: false, errorCode: 'needs_username' }

  const { data: tournament } = await supabase.from('tournaments').select('id, slug, status, rules, registration_fee, entry_unit, max_players').eq('id', tournamentId).maybeSingle()
  if (!tournament) return { ok: false, errorCode: 'tournament_not_found' }
  if (tournament.status !== 'registration_closed' && tournament.status !== 'active') {
    // While registration is open, only a full free solo cup takes a waitlist:
    // a freed spot is offered automatically.
    const eligible =
      tournament.status === 'registration_open' &&
      tournament.registration_fee === 0 &&
      tournament.entry_unit === 'solo' &&
      tournament.max_players != null
    if (!eligible) return { ok: false, errorCode: 'waitlist_not_open' }
    const { count } = await admin
      .from('tournament_registrations')
      .select('id', { count: 'exact', head: true })
      .eq('tournament_id', tournamentId)
      .eq('payment_status', 'paid')
    if ((count ?? 0) < (tournament.max_players as number)) return { ok: false, errorCode: 'waitlist_not_open' }
  }
  if (tournament.rules && !input.agreedToRules) return { ok: false, errorCode: 'rules_agreement_required' }

  const { data: existing } = await supabase.from('tournament_registrations').select('id, status').eq('tournament_id', tournamentId).eq('player_id', userId).maybeSingle()
  if (existing) return { ok: false, errorCode: existing.status === 'waitlisted' ? 'already_on_waitlist' : 'already_registered' }

  const { error: insErr } = await admin.from('tournament_registrations').insert({
    tournament_id: tournamentId, player_id: userId, payment_status: 'pending', status: 'waitlisted',
    reg_display_name: callerProfile.username, reg_whatsapp: input.whatsapp, registration_details: input.registrationDetails,
  })
  if (insErr) return { ok: false, errorCode: 'waitlist_failed' }

  return { ok: true, tournamentSlug: tournament.slug }
}
