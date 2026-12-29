'use server'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireAdmin, requireStaff } from '@/lib/admin/auth'
import { disqualifySchema, substituteSchema } from './disqualify-schema'
import { notify } from '@/lib/notifications/notify'
import { notifyInApp } from '@/lib/notifications/inbox'
import { disqualifyKey } from '@/lib/notifications/keys'
import { recomputeGroupStats } from '@/lib/matches/verify-actions'
import { refreshPlayer } from '@/lib/scoring/apply'

export type DisqualifyState = { error?: string; success?: boolean } | undefined

// Admin-only (CLAUDE.md: moderators cannot ban players). Independent of
// payment_status — refund, if any, is a separate manual refundRegistration
// call, never automatic.
export async function disqualifyRegistration(_prev: DisqualifyState, formData: FormData): Promise<DisqualifyState> {
  await requireAdmin()
  const registrationId = String(formData.get('registrationId') ?? '')
  const tournamentId = String(formData.get('tournamentId') ?? '')
  const playerId = String(formData.get('playerId') ?? '')
  const tournamentTitle = String(formData.get('tournamentTitle') ?? 'the tournament')
  if (!registrationId || !tournamentId || !playerId) return { error: 'Missing registration.' }

  const parsed = disqualifySchema.safeParse({ reason: formData.get('reason') ?? '' })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const admin = createAdminClient()

  // Atomic conditional update — only an active registration can be disqualified.
  const { data: claimed } = await admin
    .from('tournament_registrations')
    .update({
      status: 'disqualified',
      disqualified_at: new Date().toISOString(),
      disqualification_note: parsed.data.reason,
    })
    .eq('id', registrationId)
    .eq('status', 'active')
    .select('id')
  if (!claimed || claimed.length === 0) {
    return { error: 'This registration is not active (already disqualified or withdrawn).' }
  }

  await admin.from('sx_score_events').insert({
    player_id: playerId,
    match_id: null,
    event_type: 'admin_flag_conduct',
    points_delta: -50,
    note: `Disqualified from ${tournamentTitle}: ${parsed.data.reason}`,
  })
  // The insert above bypasses matchEventsFor/syncMatchEvents (it's an
  // authored event, not a match-derived one) — refresh the cached score
  // directly so profiles.sx_score doesn't go stale until the next unrelated
  // recompute.
  await refreshPlayer(admin, playerId)

  await notify({
    type: 'player_disqualified',
    playerId,
    dedupeKey: disqualifyKey(registrationId),
    tournament: tournamentTitle,
    reason: parsed.data.reason,
  })
  await notifyInApp({
    playerId,
    type: 'player_disqualified',
    title: 'Removed from tournament',
    body: `You've been removed from ${tournamentTitle}. Reason: ${parsed.data.reason}`,
  })

  revalidatePath(`/admin/tournaments/${tournamentId}/registrations`)
  return { success: true }
}

// Reassigns only not-yet-played matches and the group_memberships row — see
// design spec section C. Already-completed matches keep the removed player's
// id untouched; the substitute's standings are derived purely from matches
// they actually play going forward.
//
// The repointed membership row still carries the removed player's accumulated
// wins/goals, so the substitute must NOT be left wearing that record: this
// recomputes the affected groups before returning. Waiting for the next result
// confirmation to do it (the original design) leaves the substitute credited
// with matches they never played — indefinitely, if the group has no matches
// left to confirm.
export async function addSubstitute(_prev: DisqualifyState, formData: FormData): Promise<DisqualifyState> {
  await requireAdmin()
  const tournamentId = String(formData.get('tournamentId') ?? '')
  const disqualifiedRegistrationId = String(formData.get('disqualifiedRegistrationId') ?? '')
  if (!tournamentId || !disqualifiedRegistrationId) return { error: 'Missing tournament or disqualified registration.' }

  const parsed = substituteSchema.safeParse({ username: formData.get('username') ?? '' })
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const admin = createAdminClient()

  const { data: removedReg } = await admin
    .from('tournament_registrations')
    .select('id, player_id, status, side')
    .eq('id', disqualifiedRegistrationId)
    .maybeSingle()
  if (!removedReg) return { error: 'Disqualified registration not found.' }
  if (removedReg.status !== 'disqualified') return { error: 'This registration has not been disqualified.' }

  const { data: sub } = await admin
    .from('profiles')
    .select('id, username, whatsapp_number')
    .ilike('username', parsed.data.username)
    .maybeSingle()
  if (!sub) return { error: `No player found with username "${parsed.data.username}".` }
  if (sub.id === removedReg.player_id) return { error: 'The substitute cannot be the removed player.' }

  // A player who already joined the waitlist for this tournament has a
  // registration row with their reg_* details already captured — promote
  // that row in place instead of inserting a second one, which would
  // violate the tournament_id + player_id unique constraint.
  const { data: waitlisted } = await admin
    .from('tournament_registrations')
    .select('id')
    .eq('tournament_id', tournamentId)
    .eq('player_id', sub.id)
    .eq('status', 'waitlisted')
    .maybeSingle()

  if (waitlisted) {
    const { error: upErr } = await admin
      .from('tournament_registrations')
      .update({
        status: 'active',
        payment_status: 'paid',
        fee_waived: false,
        replaces_registration_id: removedReg.id,
        // Intergroup cups: the substitute plays for the side they step into.
        side: removedReg.side,
      })
      .eq('id', waitlisted.id)
    if (upErr) return { error: 'Could not register the substitute. Please try again.' }
  } else {
    // Not gathered by any form for an admin-picked substitute (unlike a
    // normal self-registration or a waitlist join) — best-effort backfill
    // from the player's profile so the registrations table isn't left blank.
    const { error: insErr } = await admin.from('tournament_registrations').insert({
      tournament_id: tournamentId,
      player_id: sub.id,
      payment_status: 'paid',
      fee_waived: false,
      status: 'active',
      replaces_registration_id: removedReg.id,
      side: removedReg.side,
      reg_display_name: sub.username,
      reg_whatsapp: sub.whatsapp_number,
    })
    if (insErr) {
      if ((insErr as { code?: string }).code === '23505') {
        return { error: 'This player is already registered for this tournament.' }
      }
      return { error: 'Could not register the substitute. Please try again.' }
    }
  }

  // Reassign not-yet-played matches to the substitute.
  const { data: pending } = await admin
    .from('matches')
    .select('id, player_a_id, player_b_id')
    .eq('tournament_id', tournamentId)
    .in('status', ['scheduled', 'live'])
    .or(`player_a_id.eq.${removedReg.player_id},player_b_id.eq.${removedReg.player_id}`)
  for (const m of pending ?? []) {
    const patch =
      m.player_a_id === removedReg.player_id ? { player_a_id: sub.id } : { player_b_id: sub.id }
    await admin.from('matches').update(patch).eq('id', m.id)
  }

  // Repoint the group_memberships row, if any — stats then derive purely
  // from matches the substitute actually plays via the existing recompute.
  const { data: tournamentGroups } = await admin.from('groups').select('id').eq('tournament_id', tournamentId)
  const groupIds = (tournamentGroups ?? []).map((g) => g.id)
  if (groupIds.length > 0) {
    const { data: repointed } = await admin
      .from('group_memberships')
      .update({ player_id: sub.id })
      .eq('player_id', removedReg.player_id)
      .in('group_id', groupIds)
      .select('group_id')
    for (const g of repointed ?? []) {
      await recomputeGroupStats(admin, g.group_id)
    }
  }

  revalidatePath(`/admin/tournaments/${tournamentId}/registrations`)
  revalidatePath(`/admin/tournaments/${tournamentId}/matches`)
  revalidatePath(`/admin/tournaments/${tournamentId}/bracket`)
  return { success: true }
}

// Soft-remove a registered player without the sentinel-score penalty that
// disqualification carries. Intended for pre-bracket player-count adjustments
// (e.g. trimming 22 → 20). Payment refund is handled separately.
export async function removeRegistration(
  _prev: DisqualifyState,
  formData: FormData,
): Promise<DisqualifyState> {
  await requireStaff()
  const registrationId = String(formData.get('registrationId') ?? '')
  const tournamentId = String(formData.get('tournamentId') ?? '')
  const playerId = String(formData.get('playerId') ?? '')
  const tournamentTitle = String(formData.get('tournamentTitle') ?? 'the tournament')
  if (!registrationId || !tournamentId || !playerId) return { error: 'Missing registration.' }

  const admin = createAdminClient()

  const { data: t } = await admin.from('tournaments').select('status').eq('id', tournamentId).maybeSingle()
  if (!t) return { error: 'Tournament not found.' }
  if (t.status !== 'registration_open' && t.status !== 'registration_closed') {
    return { error: 'Players can only be removed before the bracket is published.' }
  }

  const { data: claimed } = await admin
    .from('tournament_registrations')
    .update({ status: 'removed' })
    .eq('id', registrationId)
    .eq('status', 'active')
    .select('id')
  if (!claimed || claimed.length === 0) {
    return { error: 'This registration is not active.' }
  }

  await notifyInApp({
    playerId,
    type: 'player_disqualified',
    title: 'Removed from tournament',
    body: `You've been removed from ${tournamentTitle}.`,
  })

  revalidatePath(`/admin/tournaments/${tournamentId}/registrations`)
  return { success: true }
}

// Permanently delete a registration row — list cleanup only, and only for a
// row that's already out of the tournament (removed or disqualified). Every
// bit of the player's competitive data — matches, group standings,
// sx_score_events (including a disqualification's -50 conduct penalty and its
// reason), notifications — keys off player_id, not this row, so none of it is
// touched. Admin-only because deleting the row also drops its
// disqualification_note audit line.
export async function deleteRegistration(
  _prev: DisqualifyState,
  formData: FormData,
): Promise<DisqualifyState> {
  await requireAdmin()
  const registrationId = String(formData.get('registrationId') ?? '')
  const tournamentId = String(formData.get('tournamentId') ?? '')
  if (!registrationId || !tournamentId) return { error: 'Missing registration.' }

  const admin = createAdminClient()

  // A substitute registration points back here via replaces_registration_id
  // (a NO ACTION FK) — deleting this row would leave that link dangling.
  const { data: replacedBy } = await admin
    .from('tournament_registrations')
    .select('id')
    .eq('replaces_registration_id', registrationId)
    .maybeSingle()
  if (replacedBy) {
    return {
      error: 'A substitute was added for this player — the record they replaced has to stay.',
    }
  }

  const { data: deleted, error } = await admin
    .from('tournament_registrations')
    .delete()
    .eq('id', registrationId)
    .in('status', ['removed', 'disqualified'])
    .select('id')
  if (error) return { error: 'Could not delete this registration. Please try again.' }
  if (!deleted || deleted.length === 0) {
    return { error: 'Only a removed or disqualified registration can be deleted.' }
  }

  revalidatePath(`/admin/tournaments/${tournamentId}/registrations`)
  return { success: true }
}

// Delete a waitlisted registration row entirely — waitlisted players haven't
// paid or been placed, so there's nothing to preserve.
export async function removeFromWaitlist(
  _prev: DisqualifyState,
  formData: FormData,
): Promise<DisqualifyState> {
  await requireStaff()
  const registrationId = String(formData.get('registrationId') ?? '')
  const tournamentId = String(formData.get('tournamentId') ?? '')
  if (!registrationId || !tournamentId) return { error: 'Missing registration.' }

  const admin = createAdminClient()
  const { error } = await admin
    .from('tournament_registrations')
    .delete()
    .eq('id', registrationId)
    .eq('status', 'waitlisted')
  if (error) return { error: 'Could not remove from waitlist.' }

  revalidatePath(`/admin/tournaments/${tournamentId}/registrations`)
  return { success: true }
}

// Promote a waitlisted player to active registration — marks them as paid
// (fee waived by admin) so they appear in the main registrations table and
// are eligible for bracket generation.
export async function promoteFromWaitlist(
  _prev: DisqualifyState,
  formData: FormData,
): Promise<DisqualifyState> {
  await requireStaff()
  const registrationId = String(formData.get('registrationId') ?? '')
  const tournamentId = String(formData.get('tournamentId') ?? '')
  const playerId = String(formData.get('playerId') ?? '')
  const tournamentTitle = String(formData.get('tournamentTitle') ?? 'the tournament')
  if (!registrationId || !tournamentId || !playerId) return { error: 'Missing registration.' }

  const admin = createAdminClient()

  const { data: claimed } = await admin
    .from('tournament_registrations')
    .update({ status: 'active', payment_status: 'paid', fee_waived: true })
    .eq('id', registrationId)
    .eq('status', 'waitlisted')
    .select('id')
  if (!claimed || claimed.length === 0) {
    return { error: 'This player is not on the waitlist.' }
  }

  await notifyInApp({
    playerId,
    type: 'player_disqualified',
    title: "You're in!",
    body: `You've been added to ${tournamentTitle} from the waitlist.`,
  })

  revalidatePath(`/admin/tournaments/${tournamentId}/registrations`)
  return { success: true }
}
