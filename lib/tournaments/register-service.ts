import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/types'
import type { createAdminClient } from '@/lib/supabase/admin'
import { checkCanRegister } from './guard'
import { spendCoins } from '@/lib/coins/service'
import { NAIRA_PER_COIN } from '@/lib/coins/value'
import { settleReferralForPaidEntry } from '@/lib/referrals/credit'
import { finalizeSquadJoin } from './squad-membership'
import { assertNotPendingDeletion } from '@/lib/settings/restriction'
import { initializeTransaction, buildReference } from '@/lib/paystack/server'
import { SITE_URL } from '@/lib/seo/site'

type Admin = ReturnType<typeof createAdminClient>

export type RegisterErrorCode =
  | 'needs_username' | 'tournament_not_found' | 'rules_agreement_required'
  | 'already_registered' | 'tournament_full' | 'invitation_only' | 'registration_closed'
  | 'squads_not_available' | 'squad_not_found' | 'squad_not_accepting_members' | 'squad_full'
  | 'coins_not_accepted' | 'insufficient_coins' | 'registration_failed' | 'payment_init_failed'

export type RegisterInput = {
  displayName: string
  whatsapp: string
  registrationDetails: Record<string, string>
  agreedToRules: boolean
  coinsUsed: number
  squadId: string | null
}

export type RegisterResult =
  | { ok: false; errorCode: RegisterErrorCode }
  | { ok: true; status: 'confirmed'; tournamentSlug: string }
  | { ok: true; status: 'pending'; authorizationUrl: string; reference: string; tournamentSlug: string }

// Extracted from lib/tournaments/actions.ts's registerForTournament() — the
// Server Action and POST /tournaments/{id}/register both call this. The
// Server Action still owns turning a 'confirmed'/'pending' result into its
// own redirect() — this function never redirects, it only returns.
export async function performRegisterForTournament(
  supabase: SupabaseClient<Database>,
  admin: Admin,
  userId: string,
  tournamentId: string,
  input: RegisterInput,
): Promise<RegisterResult> {
  const restricted = await assertNotPendingDeletion(admin, userId)
  if (restricted) return { ok: false, errorCode: 'registration_failed' }

  const { data: callerProfile } = await supabase.from('profiles').select('username').eq('id', userId).maybeSingle()
  if (!callerProfile?.username) return { ok: false, errorCode: 'needs_username' }

  const { data: tournament } = await supabase
    .from('tournaments')
    .select('id, slug, status, max_players, rules, registration_fee, invitation_only, entry_unit, squad_size, accepts_coins')
    .eq('id', tournamentId)
    .maybeSingle()
  if (!tournament) return { ok: false, errorCode: 'tournament_not_found' }

  if (tournament.rules && !input.agreedToRules) return { ok: false, errorCode: 'rules_agreement_required' }

  const { count: paidCount } = await supabase
    .from('tournament_registrations')
    .select('id', { count: 'exact', head: true })
    .eq('tournament_id', tournamentId)
    .eq('payment_status', 'paid')

  const { data: existing } = await supabase
    .from('tournament_registrations')
    .select('id, status, payment_status, coins_used, coin_discount_naira')
    .eq('tournament_id', tournamentId)
    .eq('player_id', userId)
    .maybeSingle()

  // A released or removed entry must not be paid back into the cup, and a
  // waitlist entry is only filled by accepting an offer.
  if (existing?.status === 'removed' || existing?.status === 'disqualified') return { ok: false, errorCode: 'registration_closed' }
  if (existing?.status === 'waitlisted') return { ok: false, errorCode: 'tournament_full' }

  // Spots held for the waitlist count as taken. Only free cups hold spots.
  let held = 0
  if (tournament.registration_fee === 0) {
    const { count } = await admin
      .from('tournament_registrations')
      .select('id', { count: 'exact', head: true })
      .eq('tournament_id', tournamentId)
      .eq('status', 'waitlisted')
      .gt('offer_expires_at', new Date().toISOString())
    held = count ?? 0
  }

  const guard = checkCanRegister({
    status: tournament.status,
    paidCount: (paidCount ?? 0) + held,
    maxPlayers: tournament.max_players,
    existingStatus: existing?.payment_status ?? null,
    invitationOnly: tournament.invitation_only,
  })
  if (!guard.ok) {
    const map: Record<typeof guard.reason, RegisterErrorCode> = {
      already_registered: 'already_registered', full: 'tournament_full',
      invitation_only: 'invitation_only', not_open: 'registration_closed',
    }
    return { ok: false, errorCode: map[guard.reason] }
  }

  const squadId = input.squadId && tournament.entry_unit === 'squad' ? input.squadId : null
  if (input.squadId && !squadId) return { ok: false, errorCode: 'squads_not_available' }
  if (squadId) {
    const { data: squad } = await supabase.from('squads').select('id, tournament_id, status').eq('id', squadId).maybeSingle()
    if (!squad || squad.tournament_id !== tournamentId) return { ok: false, errorCode: 'squad_not_found' }
    if (squad.status !== 'forming') return { ok: false, errorCode: 'squad_not_accepting_members' }
    const { count: squadMemberCount } = await supabase.from('squad_members').select('*', { count: 'exact', head: true }).eq('squad_id', squadId)
    if ((squadMemberCount ?? 0) >= (tournament.squad_size ?? 0)) return { ok: false, errorCode: 'squad_full' }
  }

  const regFields = {
    // Always the account's username — input.displayName is accepted from older clients but never stored.
    reg_display_name: callerProfile.username, reg_whatsapp: input.whatsapp,
    registration_details: input.registrationDetails,
  }

  const { data: waiver } = await admin
    .from('tournament_fee_waivers')
    .select('id')
    .eq('tournament_id', tournamentId)
    .eq('player_id', userId)
    .is('redeemed_at', null)
    .maybeSingle()

  if (waiver) {
    const { data: redeemed } = await admin
      .from('tournament_fee_waivers')
      .update({ redeemed_at: new Date().toISOString() })
      .eq('id', waiver.id)
      .is('redeemed_at', null)
      .select('id')
    if (!redeemed || redeemed.length === 0) return { ok: false, errorCode: 'registration_failed' }

    const freeRegRow = { tournament_id: tournamentId, player_id: userId, payment_status: 'paid', fee_waived: true, paystack_reference: null, joining_squad_id: squadId, ...regFields }
    let waiverRegId = existing?.id
    if (!existing) {
      const { data: inserted, error: insertErr } = await admin.from('tournament_registrations').insert(freeRegRow).select('id').single()
      if (insertErr || !inserted) return { ok: false, errorCode: 'registration_failed' }
      waiverRegId = inserted.id
    } else {
      await admin.from('tournament_registrations').update({ payment_status: 'paid', fee_waived: true, paystack_reference: null, joining_squad_id: squadId, ...regFields }).eq('id', existing.id)
    }
    if (squadId && waiverRegId) await finalizeSquadJoin(admin, waiverRegId)
    return { ok: true, status: 'confirmed', tournamentSlug: tournament.slug }
  }

  if (tournament.registration_fee === 0) {
    const freeRegRow = { tournament_id: tournamentId, player_id: userId, payment_status: 'paid', fee_waived: false, paystack_reference: null, joining_squad_id: squadId, ...regFields }
    let zeroFeeRegId = existing?.id
    if (!existing) {
      const { data: inserted, error: insertErr } = await admin.from('tournament_registrations').insert(freeRegRow).select('id').single()
      if (insertErr || !inserted) return { ok: false, errorCode: 'registration_failed' }
      zeroFeeRegId = inserted.id
    } else {
      await admin.from('tournament_registrations').update({ payment_status: 'paid', fee_waived: false, paystack_reference: null, joining_squad_id: squadId, ...regFields }).eq('id', existing.id)
    }
    if (squadId && zeroFeeRegId) await finalizeSquadJoin(admin, zeroFeeRegId)
    return { ok: true, status: 'confirmed', tournamentSlug: tournament.slug }
  }

  // A retried pending payment keeps the discount its coins already bought: they are not spent twice, and
  // not lost when the retry sends none or the tournament has since stopped accepting coins.
  const carried = existing?.payment_status === 'pending' && (existing.coins_used ?? 0) > 0 ? existing : null
  let coinsUsed = carried?.coins_used ?? 0
  let coinDiscountNaira = carried?.coin_discount_naira ?? 0
  if (!carried && input.coinsUsed > 0 && tournament.registration_fee >= 500) {
    if (!tournament.accepts_coins) return { ok: false, errorCode: 'coins_not_accepted' }
    // One atomic, strict spend: refused (nothing written) when the balance is short; a database failure is
    // reported as a failed registration, never as "not enough coins".
    const spend = await spendCoins(admin, userId, input.coinsUsed, 'entry_discount', tournamentId, `Tournament entry discount — ${tournament.slug}`)
    if (!spend.ok) return { ok: false, errorCode: spend.reason === 'insufficient' ? 'insufficient_coins' : 'registration_failed' }
    coinsUsed = input.coinsUsed
    coinDiscountNaira = Math.round(coinsUsed * NAIRA_PER_COIN)
  }
  const netFee = tournament.registration_fee - coinDiscountNaira

  if (netFee <= 0) {
    const freeRegRow = { tournament_id: tournamentId, player_id: userId, payment_status: 'paid', fee_waived: false, paystack_reference: null, coins_used: coinsUsed, coin_discount_naira: coinDiscountNaira, joining_squad_id: squadId, ...regFields }
    let coinFreeRegId = existing?.id
    if (!existing) {
      const { data: inserted, error: insertErr } = await admin.from('tournament_registrations').insert(freeRegRow).select('id').single()
      if (insertErr || !inserted) return { ok: false, errorCode: 'registration_failed' }
      coinFreeRegId = inserted.id
    } else {
      await admin.from('tournament_registrations').update({ payment_status: 'paid', fee_waived: false, paystack_reference: null, coins_used: coinsUsed, coin_discount_naira: coinDiscountNaira, joining_squad_id: squadId, ...regFields }).eq('id', existing.id)
    }
    await settleReferralForPaidEntry(admin, userId, { registrationFee: tournament.registration_fee, feeWaived: false })
    if (squadId && coinFreeRegId) await finalizeSquadJoin(admin, coinFreeRegId)
    return { ok: true, status: 'confirmed', tournamentSlug: tournament.slug }
  }

  const reference = buildReference(tournamentId, userId)
  if (!existing) {
    const { error: insertErr } = await admin.from('tournament_registrations').insert({
      tournament_id: tournamentId, player_id: userId, payment_status: 'pending', paystack_reference: reference,
      coins_used: coinsUsed, coin_discount_naira: coinDiscountNaira, joining_squad_id: squadId, ...regFields,
    })
    if (insertErr) return { ok: false, errorCode: 'registration_failed' }
  } else {
    await admin.from('tournament_registrations').update({ paystack_reference: reference, coins_used: coinsUsed, coin_discount_naira: coinDiscountNaira, joining_squad_id: squadId, ...regFields }).eq('id', existing.id)
  }

  // Need the caller's email for Paystack — read it from auth via the RLS
  // client's own session (same source registerForTournament used: user.email!).
  // This calls auth.getUser() a second time rather than threading the whole
  // User object through the function, keeping the parameter list to userId
  // (matches every other already-extracted service in this codebase).
  const { data: authData } = await supabase.auth.getUser()
  try {
    const authorizationUrl = await initializeTransaction({
      email: authData.user!.email!,
      amountKobo: netFee * 100,
      reference,
      callbackUrl: `${SITE_URL}/api/paystack/callback`,
      metadata: { tournament_id: tournamentId, player_id: userId, slug: tournament.slug },
    })
    return { ok: true, status: 'pending', authorizationUrl, reference, tournamentSlug: tournament.slug }
  } catch (err) {
    console.error('[performRegisterForTournament] Paystack initialize failed', {
      tournamentId, reference, message: err instanceof Error ? err.message : String(err),
    })
    return { ok: false, errorCode: 'payment_init_failed' }
  }
}
