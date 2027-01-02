import { heldSpots, offerLapsed, paidSpots } from './capacity'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/types'
import type { createAdminClient } from '@/lib/supabase/admin'
import { resolveRegistrationView, type RegView } from './view'

type Admin = ReturnType<typeof createAdminClient>

export interface RegistrationState {
  view: RegView
  feeNaira: number
  hasWaiver: boolean
  coinDiscountEligible: boolean
  agreementRequired: boolean
}

// New composition (spec S5.2) — not extracted from one existing function.
// The view-state machine IS extracted, from resolveRegistrationView(); the
// waiver lookup and coin-discount eligibility are genuinely new, composed
// alongside it here.
export async function buildRegistrationState(
  supabase: SupabaseClient<Database>,
  admin: Admin,
  tournamentId: string,
  userId: string | null,
): Promise<RegistrationState | null> {
  const { data: tournament } = await supabase
    .from('tournaments')
    .select('id, status, registration_fee, max_players, invitation_only, rules, accepts_coins')
    .eq('id', tournamentId)
    .maybeSingle()
  if (!tournament) return null

  let paidCount = 0
  let existingStatus: string | null = null
  let registrationStatus: string | null = null
  let hasWaiver = false

  if (userId) {
    paidCount = (await paidSpots(admin, tournamentId)) + (await heldSpots(admin, tournamentId, tournament.registration_fee))

    const { data: existing } = await supabase
      .from('tournament_registrations')
      .select('id, payment_status, status, offered_at, offer_expires_at')
      .eq('tournament_id', tournamentId)
      .eq('player_id', userId)
      .maybeSingle()
    const lapsed = offerLapsed(existing, tournament.registration_fee)
    existingStatus = lapsed ? null : (existing?.payment_status ?? null)
    registrationStatus = lapsed ? null : (existing?.status ?? null)

    const { data: waiver } = await admin
      .from('tournament_fee_waivers')
      .select('id')
      .eq('tournament_id', tournamentId)
      .eq('player_id', userId)
      .is('redeemed_at', null)
      .maybeSingle()
    hasWaiver = !!waiver
  }

  const view = resolveRegistrationView({
    status: tournament.status,
    loggedIn: userId !== null,
    paidCount,
    maxPlayers: tournament.max_players,
    existingStatus,
    registrationStatus,
    invitationOnly: tournament.invitation_only,
  })

  return {
    view,
    feeNaira: tournament.registration_fee,
    hasWaiver,
    coinDiscountEligible: userId !== null && tournament.accepts_coins && tournament.registration_fee >= 500 && !hasWaiver,
    agreementRequired: !!tournament.rules,
  }
}
