'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireStaff, requireAdmin } from '@/lib/admin/auth'
import { type TournamentInput } from './admin-schema'
import { parseForm } from './admin-form'
import { slugify } from './slug'
import { createPromoSteps, reschedulePromoSteps } from './promo-service'
import { missingForPublish } from './readiness'
import { manualCreditWallet } from '@/lib/admin/wallet-actions'
import { createAdminClient } from '@/lib/supabase/admin'
import { fromDateTimeLocal } from '@/lib/format'
import { recomputeGroupStats } from '@/lib/matches/verify-actions'
import { broadcastInApp } from '@/lib/notifications/inbox'
import { broadcastPush } from '@/lib/notifications/push'

export type TournamentFormState = { error?: string; success?: boolean } | undefined
export type PublishState = { error?: string; fieldErrors?: string[]; success?: boolean } | undefined

// Map validated form values onto the tournaments row columns (empty string -> null).
function toRow(d: TournamentInput) {
  const orNull = (v: string) => (v === '' ? null : v)
  return {
    title: d.title,
    game_id: d.gameId,
    description: orNull(d.description),
    banner_url: orNull(d.bannerUrl),
    card_image_url: orNull(d.cardImageUrl),
    registration_fee: d.registrationFee,
    accepts_coins: d.acceptsCoins,
    prize_pool: d.prizePool,
    max_players: d.maxPlayers === '' ? null : d.maxPlayers,
    // The inputs are WAT wall-clock times.
    registration_start: fromDateTimeLocal(d.registrationStart),
    registration_end: fromDateTimeLocal(d.registrationEnd),
    tournament_start: fromDateTimeLocal(d.tournamentStart),
    tournament_end: fromDateTimeLocal(d.tournamentEnd),
    rules: orNull(d.rules),
    data_support_text: orNull(d.dataSupportText),
    data_support_whatsapp: orNull(d.dataSupportWhatsapp),
    tournament_type: d.tournamentType,
    season_id: d.seasonId === '' ? null : d.seasonId,
    invitation_only: d.tournamentType === 'masters' || d.tournamentType === 'champions_cup',
    format: d.format,
    side_a_name: orNull(d.sideAName),
    side_b_name: orNull(d.sideBName),
    manual_knockout_pairing: d.manualKnockoutPairing,
    competition_format: d.competitionFormat,
    entry_unit: d.entryUnit,
    squad_size: d.squadSize === '' ? null : d.squadSize,
    mode_id: d.modeId === '' ? null : d.modeId,
    format_id: d.formatId === '' ? null : d.formatId,
    default_map_id: d.defaultMapId === '' ? null : d.defaultMapId,
    match_rule_id: d.matchRuleId === '' ? null : d.matchRuleId,
    match_type_id: d.matchTypeId === '' ? null : d.matchTypeId,
    prize_second: d.prizeSecond === '' ? null : d.prizeSecond,
    prize_third: d.prizeThird === '' ? null : d.prizeThird,
    sponsor_name: orNull(d.sponsorName),
    sponsor_amount: d.sponsorAmount || 0,
  }
}

// Left out for moderators, so their saves never change the flag. A database
// trigger enforces the same rule for direct writes.
const adminOnlyFlags = (d: TournamentInput, isAdmin: boolean) =>
  isAdmin ? { is_test: d.isTest, use_agreed_time: d.useAgreedTime, requires_confirmation: d.requiresConfirmation } : {}

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === '23505'
}

export async function createTournament(
  _prev: TournamentFormState,
  formData: FormData,
): Promise<TournamentFormState> {
  const { isAdmin } = await requireStaff()
  const parsed = parseForm(formData)
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const base = slugify(parsed.data.slug || parsed.data.title)
  if (!base) return { error: 'Enter a title that produces a valid URL slug.' }

  const supabase = createClient()
  const row = { ...toRow(parsed.data), ...adminOnlyFlags(parsed.data, isAdmin), status: 'draft' }

  // Insert, retrying with a random suffix if the slug collides (23505).
  let slug = base
  let newId: string | null = null
  for (let i = 0; i < 5; i++) {
    const { data, error } = await supabase
      .from('tournaments')
      .insert({ ...row, slug })
      .select('id')
      .single()
    if (!error) {
      newId = data.id
      break
    }
    if (!isUniqueViolation(error)) return { error: 'Could not create the tournament. Please try again.' }
    slug = `${base}-${Math.random().toString(36).slice(2, 6)}`
  }
  if (!newId) return { error: 'Could not generate a unique URL slug. Try a different title.' }

  revalidatePath('/admin/tournaments')
  revalidatePath('/tournaments')
  redirect(`/admin/tournaments/${newId}/edit`)
}

export async function updateTournament(
  _prev: TournamentFormState,
  formData: FormData,
): Promise<TournamentFormState> {
  const { isAdmin } = await requireStaff()
  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Missing tournament.' }
  const parsed = parseForm(formData)
  if (!parsed.success) return { error: parsed.error.issues[0].message }

  const supabase = createClient()
  const { data: current } = await supabase
    .from('tournaments')
    .select('status, slug, registration_start, registration_end, tournament_start, tournament_end')
    .eq('id', id)
    .maybeSingle()
  if (!current) return { error: 'Tournament not found.' }

  // Slug is editable only while draft; otherwise keep the stored slug.
  let slug = current.slug
  if (current.status === 'draft') {
    const base = slugify(parsed.data.slug || parsed.data.title)
    if (!base) return { error: 'Enter a title that produces a valid URL slug.' }
    slug = base
  }

  // Compared before the write: did any of the dates change?
  const saved = toRow(parsed.data)
  const moved = (['registration_start', 'registration_end', 'tournament_start', 'tournament_end'] as const).some(
    (k) => Date.parse(saved[k] ?? '') !== Date.parse(current[k] ?? '') && (saved[k] || current[k]),
  )

  const { error } = await supabase
    .from('tournaments')
    .update({ ...saved, ...adminOnlyFlags(parsed.data, isAdmin), slug })
    .eq('id', id)
  if (error) {
    if (isUniqueViolation(error)) return { error: 'That URL slug is already taken.' }
    return { error: 'Could not save changes. Please try again.' }
  }

  if (moved) {
    await reschedulePromoSteps(
      createAdminClient(),
      id,
      {
        registrationStart: saved.registration_start,
        registrationEnd: saved.registration_end,
        tournamentStart: saved.tournament_start,
        tournamentEnd: saved.tournament_end,
      },
      new Date(),
    )
  }

  revalidatePath('/admin/tournaments')
  revalidatePath('/tournaments')
  revalidatePath(`/tournaments/${slug}`)
  return { success: true }
}

export async function deleteTournament(
  _prev: TournamentFormState,
  formData: FormData,
): Promise<TournamentFormState> {
  await requireAdmin()
  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Missing tournament.' }

  const supabase = createClient()
  const { data: current } = await supabase
    .from('tournaments')
    .select('status')
    .eq('id', id)
    .maybeSingle()
  if (!current) return { error: 'Tournament not found.' }

  // Server-side guard: a cup can be deleted only while nobody has entered it
  // (any payment status, any registration status) and it has no matches. This is
  // what makes the ON DELETE CASCADE safe: no payments, results or SX Score
  // history can be attached to it. Anything else is deactivated instead.
  const [{ count: regs, error: regErr }, { count: matches, error: matchErr }] = await Promise.all([
    supabase.from('tournament_registrations').select('id', { count: 'exact', head: true }).eq('tournament_id', id),
    supabase.from('matches').select('id', { count: 'exact', head: true }).eq('tournament_id', id),
  ])
  if (regErr || matchErr || regs == null || matches == null) {
    return { error: 'Could not check the tournament for entries. Nothing was deleted.' }
  }
  if (regs > 0 || matches > 0) {
    return { error: 'This tournament has entries or matches, so it cannot be deleted. Deactivate it instead.' }
  }

  const { error } = await supabase.from('tournaments').delete().eq('id', id)
  if (error) return { error: 'Could not delete the tournament.' }

  revalidatePath('/admin/tournaments')
  revalidatePath('/tournaments')
  revalidatePath('/')
  revalidatePath('/sitemap.xml')
  return { success: true }
}

// Deactivate (hidden = true) or reactivate (hidden = false) a cup. Deactivating
// sets `is_test`, which every public list, count, ranking, profile, sitemap and
// metadata path already filters on, so the cup vanishes from them and from the
// totals. Nothing is deleted and no money, SX Score, wins or coins are touched.
// A database trigger (guard_tournament_is_test) also refuses non-admin writes.
export async function setTournamentHidden(
  _prev: TournamentFormState,
  formData: FormData,
): Promise<TournamentFormState> {
  await requireAdmin()
  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Missing tournament.' }
  const hidden = formData.get('hidden') === 'true'

  const supabase = createClient()
  const { data: current } = await supabase.from('tournaments').select('slug').eq('id', id).maybeSingle()
  if (!current) return { error: 'Tournament not found.' }

  const { error } = await supabase.from('tournaments').update({ is_test: hidden }).eq('id', id)
  if (error) return { error: hidden ? 'Could not deactivate the tournament.' : 'Could not reactivate the tournament.' }

  revalidatePath('/admin/tournaments')
  revalidatePath('/tournaments')
  revalidatePath(`/tournaments/${current.slug}`)
  revalidatePath('/')
  revalidatePath('/sitemap.xml')
  return { success: true }
}

export async function openRegistration(
  _prev: PublishState,
  formData: FormData,
): Promise<PublishState> {
  await requireStaff()
  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Missing tournament.' }

  const supabase = createClient()
  const { data: t } = await supabase
    .from('tournaments')
    .select(
      'status, title, game_id, max_players, registration_fee, prize_pool, registration_start, registration_end, tournament_start, tournament_end',
    )
    .eq('id', id)
    .maybeSingle()
  if (!t) return { error: 'Tournament not found.' }
  if (t.status !== 'draft')
    return { error: 'Registration can only be opened for a draft tournament.' }

  const missing = missingForPublish({
    gameId: t.game_id,
    maxPlayers: t.max_players,
    registrationFee: t.registration_fee,
    prizePool: t.prize_pool,
    dates: [t.registration_start, t.registration_end, t.tournament_start, t.tournament_end],
  })
  if (missing.length > 0) return { fieldErrors: missing }

  const { error } = await supabase
    .from('tournaments')
    .update({ status: 'registration_open' })
    .eq('id', id)
  if (error) return { error: 'Could not open registration.' }

  // A failure here is logged, not returned: the cup is already open, and the checklist can be added from its page.
  await createPromoSteps(
    createAdminClient(),
    id,
    {
      registrationStart: t.registration_start,
      registrationEnd: t.registration_end,
      tournamentStart: t.tournament_start,
      tournamentEnd: t.tournament_end,
    },
    new Date(),
  )

  void broadcastInApp({
    type: 'tournament_announced',
    title: 'New tournament!',
    body: `${t.title} is open for registration.`,
    link: '/tournaments',
  })
  void broadcastPush({ type: 'tournament_announced', tournament: t.title }, { url: '/tournaments' })

  revalidatePath('/admin/tournaments')
  revalidatePath('/tournaments')
  return { success: true }
}

export async function cancelTournament(
  _prev: TournamentFormState,
  formData: FormData,
): Promise<TournamentFormState> {
  await requireAdmin()
  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Missing tournament.' }

  const supabase = createClient()
  const { data: current } = await supabase.from('tournaments').select('status').eq('id', id).maybeSingle()
  if (!current) return { error: 'Tournament not found.' }
  if (!['registration_open', 'registration_closed', 'active'].includes(current.status)) {
    return { error: 'Only a live or announced tournament can be cancelled.' }
  }

  const { error: cancelErr } = await supabase.from('tournaments').update({ status: 'cancelled' }).eq('id', id)
  if (cancelErr) return { error: 'Could not cancel the tournament.' }

  revalidatePath('/admin/tournaments')
  revalidatePath(`/admin/tournaments/${id}/registrations`)
  return { success: true }
}

export type RefundState = { error?: string; success?: boolean } | undefined

export async function refundRegistration(
  _prev: RefundState,
  formData: FormData,
): Promise<RefundState> {
  await requireAdmin()
  const registrationId = String(formData.get('registrationId') ?? '')
  const tournamentId = String(formData.get('tournamentId') ?? '')
  const playerId = String(formData.get('playerId') ?? '')
  const amount = Number(formData.get('amount'))
  const reason = String(formData.get('reason') ?? '')
  if (!registrationId || !playerId) return { error: 'Missing registration.' }
  if (!Number.isInteger(amount) || amount <= 0) return { error: 'Invalid refund amount.' }
  if (!reason.trim()) return { error: 'Missing refund reason.' }

  const admin = createAdminClient()

  // Atomic conditional update — same non-race pattern as waiver redemption.
  // If no row comes back, someone already refunded this registration.
  const { data: claimed } = await admin
    .from('tournament_registrations')
    .update({ payment_status: 'refunded' })
    .eq('id', registrationId)
    .eq('payment_status', 'paid')
    .select('id')
  if (!claimed || claimed.length === 0) {
    return { error: 'This registration has already been refunded or is not paid.' }
  }

  const result = await manualCreditWallet(playerId, amount, reason.trim())
  if ('error' in result) {
    // Roll back the claim so the row is refundable again — a failed wallet
    // credit must never leave a registration marked refunded with no credit.
    await admin.from('tournament_registrations').update({ payment_status: 'paid' }).eq('id', registrationId)
    return { error: `Refund could not be completed: ${result.error}` }
  }

  revalidatePath(`/admin/tournaments/${tournamentId}/registrations`)
  return { success: true }
}

export type RecomputeState = { error?: string; success?: boolean; groups?: number } | undefined

// Rebuilds every group's table from its confirmed results. Standings are
// denormalized onto group_memberships and normally refreshed as a side effect
// of confirming a result, so anything that changes a group's shape WITHOUT a
// result being confirmed — a substitution, or a bug fix to the tally itself —
// leaves a stale table until the next confirmation. This is the explicit
// admin action to bring it back in line.
//
// Deliberately stats-only (recomputeGroupStats, not recomputeGroupAndMaybeAdvance):
// refreshing a table must never generate the knockout bracket as a side effect.
// It writes no match result or status, only figures derived from results the
// admin already confirmed, so it is safe to run at any point.
export async function recomputeStandings(
  _prev: RecomputeState,
  formData: FormData,
): Promise<RecomputeState> {
  await requireStaff()
  const tournamentId = String(formData.get('tournamentId') ?? '')
  if (!tournamentId) return { error: 'Missing tournament.' }

  const admin = createAdminClient()
  const { data: groups } = await admin.from('groups').select('id').eq('tournament_id', tournamentId)
  if (!groups || groups.length === 0) return { error: 'This tournament has no groups to recompute.' }

  for (const g of groups) {
    await recomputeGroupStats(admin, g.id)
  }

  revalidatePath(`/admin/tournaments/${tournamentId}/bracket`)
  revalidatePath(`/tournaments`)
  return { success: true, groups: groups.length }
}
