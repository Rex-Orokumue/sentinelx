'use server'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireStaff, requireAdmin } from '@/lib/admin/auth'
import { resolveGroupCount, snakeDistribute, roundRobinPairs, knockoutRound1, crossGroupPairs } from './draw'
import { nextRoundScheduledAt, addRoundGapDays } from './round-schedule'
import { sidesReadiness, drawMatchesSides } from './sides'
import { seededPaidPlayers, seededPaidSquads } from './seeded-players'
import { soloEntrantRows, squadEntrantRows } from './entrants'
import { autoGroupIntoSquads, squadNameFor, unplacedPlayerIds } from './squad-lifecycle'
import { uniqueInviteCode } from './squad-membership'
import { refundFormingSquads } from './squad-refund'
import { notifyNewFixtures } from '@/lib/notifications/fixture-created'
import { notifyBoth } from '@/lib/notifications/send'

export type BracketState = { error?: string; success?: boolean } | undefined

type Admin = ReturnType<typeof createAdminClient>

async function clearBracket(admin: Admin, tournamentId: string): Promise<void> {
  // Matches must go first: matches.group_id has no ON DELETE CASCADE, so deleting
  // groups while matches still reference them fails the FK constraint. Deleting all
  // matches (group-stage and knockout) up front makes the groups delete safe — groups
  // cascade to group_memberships on their own.
  const { error: matchesErr } = await admin.from('matches').delete().eq('tournament_id', tournamentId)
  if (matchesErr) throw new Error(`Failed to clear existing matches: ${matchesErr.message}`)
  const { error: groupsErr } = await admin.from('groups').delete().eq('tournament_id', tournamentId)
  if (groupsErr) throw new Error(`Failed to clear existing groups: ${groupsErr.message}`)
}

// Points-race equivalent of generate(): no bracket, no groups — just the
// entrants that will be drawn into lobbies when a stage opens.
//
// Replaces rather than appends, so re-closing after a reopen produces exactly
// the paid field rather than accumulating stale entrants. Safe because a
// tournament can only be reopened before any stage has run.
async function createSoloEntrants(admin: Admin, tournamentId: string, seeded: string[]): Promise<void> {
  const { data: profiles } = await admin
    .from('profiles')
    .select('id, display_name, username')
    .in('id', seeded)
  const nameById = new Map(
    (profiles ?? []).map((p) => [p.id as string, (p.display_name ?? p.username ?? '') as string]),
  )

  const { error: delErr } = await admin
    .from('tournament_entrants')
    .delete()
    .eq('tournament_id', tournamentId)
  if (delErr) throw new Error(`Failed to clear existing entrants: ${delErr.message}`)

  const rows = soloEntrantRows(
    tournamentId,
    // seededPaidPlayers order is preserved, so entrant creation order matches
    // seeding order.
    seeded.map((id) => ({ playerId: id, displayName: nameById.get(id) ?? '' })),
  )
  if (rows.length === 0) return

  const { error } = await admin.from('tournament_entrants').insert(rows)
  if (error) throw new Error(`Failed to create entrants: ${error.message}`)
}

// Squad-race equivalent of createSoloEntrants: one entrant per complete
// squad. Replaces rather than appends, same reason createSoloEntrants does.
async function createSquadEntrants(admin: Admin, tournamentId: string): Promise<void> {
  const { data: squads } = await admin
    .from('squads')
    .select('id, name')
    .eq('tournament_id', tournamentId)
    .eq('status', 'complete')

  const { error: delErr } = await admin.from('tournament_entrants').delete().eq('tournament_id', tournamentId)
  if (delErr) throw new Error(`Failed to clear existing entrants: ${delErr.message}`)

  const rows = squadEntrantRows(
    tournamentId,
    (squads ?? []).map((s) => ({ squadId: s.id, displayName: s.name })),
  )
  if (rows.length === 0) return

  const { error } = await admin.from('tournament_entrants').insert(rows)
  if (error) throw new Error(`Failed to create entrants: ${error.message}`)
}

// Admin-arranged squad formation (spec §5.2). Takes every paid registrant not
// already in a complete squad (a self-serve squad that reached team_size
// before close is left untouched), shuffles, and splits into groups of
// exactly team_size via autoGroupIntoSquads — anyone left over is returned,
// not force-assigned, for the admin review screen to place explicitly.
async function autoGroupRemainingPlayers(
  admin: Admin,
  tournamentId: string,
  teamSize: number,
): Promise<{ leftover: string[] }> {
  const { data: paidRegs } = await admin
    .from('tournament_registrations')
    .select('player_id')
    .eq('tournament_id', tournamentId)
    .eq('payment_status', 'paid')
    .eq('status', 'active')

  const { data: completeSquads } = await admin
    .from('squads')
    .select('id')
    .eq('tournament_id', tournamentId)
    .eq('status', 'complete')
  const completeSquadIds = (completeSquads ?? []).map((s) => s.id)

  let placedIds = new Set<string>()
  if (completeSquadIds.length > 0) {
    const { data: placed } = await admin.from('squad_members').select('player_id').in('squad_id', completeSquadIds)
    placedIds = new Set((placed ?? []).map((r) => r.player_id as string))
  }

  const unplaced = (paidRegs ?? []).map((r) => r.player_id as string).filter((id) => !placedIds.has(id))
  const { groups, leftover } = autoGroupIntoSquads(unplaced, teamSize)
  if (groups.length === 0) return { leftover }

  const { count: existingSquadCount } = await admin
    .from('squads')
    .select('*', { count: 'exact', head: true })
    .eq('tournament_id', tournamentId)

  for (let i = 0; i < groups.length; i++) {
    const group = groups[i]
    const inviteCode = await uniqueInviteCode(admin)
    const { data: squad } = await admin
      .from('squads')
      .insert({
        tournament_id: tournamentId,
        name: squadNameFor((existingSquadCount ?? 0) + i + 1),
        captain_id: group[0],
        invite_code: inviteCode,
        // No 'forming' wait — payment already happened via ordinary solo
        // registration (spec §5.2 step 3).
        status: 'complete',
      })
      .select('id')
      .single()
    if (!squad) continue
    const { error: memberInsertErr } = await admin.from('squad_members').insert(
      group.map((playerId, idx) => ({
        squad_id: squad.id,
        tournament_id: tournamentId,
        player_id: playerId,
        role: idx === 0 ? 'captain' : 'member',
      })),
    )
    // A multi-row insert is all-or-nothing — if it fails (e.g. a player still
    // has a stale squad_members row from another squad), don't leave a
    // 'complete' squad with zero members and its would-be roster stranded
    // with no squad at all. Drop the empty squad and surface the failure so
    // the admin sees it on the review screen rather than a silent gap.
    if (memberInsertErr) {
      await admin.from('squads').delete().eq('id', squad.id)
      throw new Error(`Failed to assign players to ${squadNameFor((existingSquadCount ?? 0) + i + 1)}: ${memberInsertErr.message}`)
    }
  }

  return { leftover }
}

const SOLO_ONLY = 'Intergroup cups are for solo players only.'

// The entrants of an intergroup cup, each with the side staff gave them.
async function loadSideEntrants(
  admin: Admin,
  tournamentId: string,
  playerIds: string[],
): Promise<{ playerId: string; username: string; side: string | null }[]> {
  const { data: regs, error: regErr } = await admin
    .from('tournament_registrations')
    .select('player_id, side')
    .eq('tournament_id', tournamentId)
    .eq('status', 'active')
    .in('player_id', playerIds)
  if (regErr) throw new Error(`Failed to load sides: ${regErr.message}`)
  const { data: profiles, error: profileErr } = await admin.from('profiles').select('id, username').in('id', playerIds)
  if (profileErr) throw new Error(`Failed to load players: ${profileErr.message}`)
  const sideById = new Map((regs ?? []).map((r) => [r.player_id, r.side]))
  const nameById = new Map((profiles ?? []).map((p) => [p.id, p.username]))
  return playerIds.map((id) => ({ playerId: id, username: nameById.get(id) ?? id, side: sideById.get(id) ?? null }))
}

function shuffled<T>(items: T[]): T[] {
  const out = items.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

// One table for everyone, but matches only across the two sides, one matchday
// every round_gap_days. Checks sides BEFORE clearing, so a refused re-roll
// leaves the existing draw in place.
async function generateIntergroup(admin: Admin, tournamentId: string, seeded: string[]): Promise<void> {
  const entrants = await loadSideEntrants(admin, tournamentId, seeded)
  const { problem } = sidesReadiness(entrants)
  if (problem) throw new Error(problem)

  await clearBracket(admin, tournamentId)
  const firstDay = await nextRoundScheduledAt(admin, tournamentId)
  const { data: t } = await admin.from('tournaments').select('round_gap_days').eq('id', tournamentId).maybeSingle()
  const gap = t?.round_gap_days ?? 1

  const { data: grp, error: grpErr } = await admin
    .from('groups')
    .insert({ tournament_id: tournamentId, name: 'General League Table' })
    .select('id')
    .single()
  if (grpErr || !grp) throw new Error('Failed to create the league table.')
  const { error: memberErr } = await admin
    .from('group_memberships')
    .insert(seeded.map((id) => ({ group_id: grp.id, player_id: id })))
  if (memberErr) throw new Error(`Failed to fill the league table: ${memberErr.message}`)

  const side = (s: string) => shuffled(entrants.filter((e) => e.side === s).map((e) => e.playerId))
  const { error: matchErr } = await admin.from('matches').insert(
    crossGroupPairs(side('a'), side('b')).map(({ matchday, a, b }) => ({
      tournament_id: tournamentId,
      round: 'group',
      group_id: grp.id,
      status: 'scheduled',
      player_a_id: a,
      player_b_id: b,
      ...(firstDay ? { scheduled_at: addRoundGapDays(firstDay, matchday * gap), is_full_day: true } : {}),
    })),
  )
  if (matchErr) throw new Error(`Failed to create the matches: ${matchErr.message}`)
}

async function generate(
  admin: Admin,
  tournamentId: string,
  seeded: string[],
  g: number,
  format: string,
  kind: 'solo' | 'squad' = 'solo',
): Promise<void> {
  if (format === 'intergroup') {
    if (kind === 'squad') throw new Error(SOLO_ONLY)
    await generateIntergroup(admin, tournamentId, seeded)
    return
  }

  await clearBracket(admin, tournamentId)
  const roundDate = await nextRoundScheduledAt(admin, tournamentId)
  const schedule = roundDate ? { scheduled_at: roundDate, is_full_day: true } : {}
  const sideCols = (a: string, b: string | null) =>
    kind === 'squad' ? { team_a_id: a, team_b_id: b } : { player_a_id: a, player_b_id: b }
  const memberCol = (id: string) => (kind === 'squad' ? { team_id: id } : { player_id: id })

  if (format === 'round_robin') {
    const { data: grp } = await admin
      .from('groups')
      .insert({ tournament_id: tournamentId, name: 'League Table' })
      .select('id')
      .single()
    if (!grp) return
    await admin.from('group_memberships').insert(seeded.map((id) => ({ group_id: grp.id, ...memberCol(id) })))
    const pairs = roundRobinPairs(seeded)
    if (pairs.length > 0) {
      await admin.from('matches').insert(
        pairs.map(([a, b]) => ({
          tournament_id: tournamentId,
          round: 'group',
          group_id: grp.id,
          status: 'scheduled',
          ...sideCols(a, b),
          ...schedule,
        })),
      )
    }
    return
  }

  if (g === 0) {
    const { round, matches, byePlayerIds } = knockoutRound1(seeded)
    const rows = [
      ...matches.map(([a, b]) => ({
        tournament_id: tournamentId,
        round,
        group_id: null,
        status: 'scheduled',
        ...sideCols(a, b),
        ...schedule,
      })),
      ...byePlayerIds.map((id) => ({
        tournament_id: tournamentId,
        round,
        group_id: null,
        status: 'bye',
        ...sideCols(id, null),
        ...schedule,
      })),
    ]
    if (rows.length > 0) await admin.from('matches').insert(rows)
    return
  }

  const groups = snakeDistribute(seeded, g)
  for (let i = 0; i < groups.length; i++) {
    const { data: grp } = await admin
      .from('groups')
      .insert({ tournament_id: tournamentId, name: `Group ${String.fromCharCode(65 + i)}` })
      .select('id')
      .single()
    if (!grp) continue
    await admin.from('group_memberships').insert(groups[i].map((id) => ({ group_id: grp.id, ...memberCol(id) })))
    const pairs = roundRobinPairs(groups[i])
    if (pairs.length > 0) {
      await admin.from('matches').insert(
        pairs.map(([a, b]) => ({
          tournament_id: tournamentId,
          round: 'group',
          group_id: grp.id,
          status: 'scheduled',
          ...sideCols(a, b),
          ...schedule,
        })),
      )
    }
  }
}

function parseGroupsField(formData: FormData): number | undefined {
  const raw = formData.get('groups')
  if (typeof raw !== 'string' || raw === '') return undefined
  const n = Number(raw)
  return Number.isFinite(n) ? n : undefined
}

function parseRoundStartDate(formData: FormData): string | null {
  const raw = formData.get('roundStartDate')
  return typeof raw === 'string' && raw !== '' ? raw : null
}

function parseRoundGapDays(formData: FormData): number {
  const raw = formData.get('roundGapDays')
  const n = typeof raw === 'string' ? Number(raw) : NaN
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1
}

function revalidateAdmin(tournamentId: string): void {
  revalidatePath(`/admin/tournaments/${tournamentId}/bracket`)
  revalidatePath('/admin/tournaments')
}

export async function closeRegistration(
  _prev: BracketState,
  formData: FormData,
): Promise<BracketState> {
  await requireStaff()
  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Missing tournament.' }

  const admin = createAdminClient()
  const { data: t } = await admin
    .from('tournaments')
    .select('status, format, competition_format, entry_unit')
    .eq('id', id)
    .maybeSingle()
  if (!t) return { error: 'Tournament not found.' }
  if (t.status !== 'registration_open') return { error: 'Registration is not open.' }

  const seeded = await seededPaidPlayers(admin, id)
  if (seeded.length < 2) return { error: 'Need at least 2 paid players to close registration.' }

  // Refused before anything changes, so registration stays open while staff
  // finish assigning sides.
  if (t.format === 'intergroup' && t.competition_format !== 'points_race') {
    if (t.entry_unit === 'squad') return { error: SOLO_ONLY }
    try {
      const { problem } = sidesReadiness(await loadSideEntrants(admin, id, seeded))
      if (problem) return { error: problem }
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'Failed to load sides.' }
    }
  }

  if (t.competition_format === 'points_race') {
    if (t.entry_unit === 'squad') {
      // Refunds + squad assembly are financial/roster-shaping actions —
      // requireStaff() above already passed, but a moderator must not reach
      // this far (CLAUDE.md: moderators get "no financial actions").
      await requireAdmin()

      const { data: squadTournament } = await admin.from('tournaments').select('squad_size').eq('id', id).maybeSingle()
      const teamSize = squadTournament?.squad_size
      if (!teamSize) return { error: 'This tournament has no squad size configured.' }

      await refundFormingSquads(admin, id)
      try {
        await autoGroupRemainingPlayers(admin, id, teamSize)
      } catch (e) {
        return { error: e instanceof Error ? e.message : 'Failed to auto-group remaining players into squads.' }
      }

      await admin.from('tournaments').update({ status: 'registration_closed' }).eq('id', id)
      try {
        await createSquadEntrants(admin, id)
      } catch (e) {
        return { error: e instanceof Error ? e.message : 'Failed to create entrants.' }
      }
      revalidateAdmin(id)
      revalidatePath(`/admin/tournaments/${id}/squads`)
      return { success: true }
    }

    await admin.from('tournaments').update({ status: 'registration_closed' }).eq('id', id)
    try {
      await createSoloEntrants(admin, id, seeded)
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'Failed to create entrants.' }
    }
    revalidateAdmin(id)
    return { success: true }
  }

  // Head-to-head, entry_unit='squad' (team-vs-team): finalize squads exactly
  // like the points-race squad branch above (refund anyone still forming,
  // auto-group the leftover paid solo registrants), then seed and generate
  // the bracket from complete squads instead of individual players. No
  // tournament_entrants row here — head-to-head references squads directly
  // via matches.team_a_id/team_b_id (spec §4.4), unlike points-race squads.
  if (t.entry_unit === 'squad') {
    await requireAdmin()

    const { data: squadTournament } = await admin.from('tournaments').select('squad_size').eq('id', id).maybeSingle()
    const teamSize = squadTournament?.squad_size
    if (!teamSize) return { error: 'This tournament has no squad size configured.' }

    await refundFormingSquads(admin, id)
    try {
      await autoGroupRemainingPlayers(admin, id, teamSize)
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'Failed to auto-group remaining players into squads.' }
    }

    const seededSquads = await seededPaidSquads(admin, id)
    if (seededSquads.length < 2) return { error: 'Need at least 2 complete squads to close registration.' }
    if (seededSquads.length > 64) return { error: 'At most 64 squads are supported.' }

    const g = resolveGroupCount(parseGroupsField(formData), seededSquads.length)
    const roundStartDate = parseRoundStartDate(formData)
    const roundGapDays = parseRoundGapDays(formData)
    await admin
      .from('tournaments')
      .update({ status: 'registration_closed', round_start_date: roundStartDate, round_gap_days: roundGapDays })
      .eq('id', id)
    try {
      await generate(admin, id, seededSquads, g, t.format, 'squad')
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'Failed to generate the bracket.' }
    }
    revalidateAdmin(id)
    revalidatePath(`/admin/tournaments/${id}/squads`)
    return { success: true }
  }

  // Head-to-head, entry_unit='solo' (unchanged): a knockout bracket is
  // power-of-two bounded, which a BR field of 96 across four lobbies is not.
  if (seeded.length > 64) return { error: 'At most 64 players are supported.' }

  const g = resolveGroupCount(parseGroupsField(formData), seeded.length)
  const roundStartDate = parseRoundStartDate(formData)
  const roundGapDays = parseRoundGapDays(formData)
  await admin
    .from('tournaments')
    .update({
      status: 'registration_closed',
      round_start_date: roundStartDate,
      round_gap_days: roundGapDays,
    })
    .eq('id', id)
  try {
    await generate(admin, id, seeded, g, t.format)
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Failed to generate the bracket.' }
  }
  revalidateAdmin(id)
  return { success: true }
}

// Revert a closed-but-not-yet-published tournament back to registration_open
// so the admin can add/remove players before re-closing. Clears the generated
// bracket — a fresh draw will be created when registration is closed again.
export async function reopenRegistration(
  _prev: BracketState,
  formData: FormData,
): Promise<BracketState> {
  await requireStaff()
  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Missing tournament.' }

  const admin = createAdminClient()
  const { data: t } = await admin.from('tournaments').select('status').eq('id', id).maybeSingle()
  if (!t) return { error: 'Tournament not found.' }
  if (t.status !== 'registration_closed')
    return { error: 'Only a closed (unpublished) tournament can be reopened.' }

  try {
    await clearBracket(admin, id)
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Failed to clear the bracket.' }
  }
  await admin.from('tournaments').update({ status: 'registration_open' }).eq('id', id)
  revalidateAdmin(id)
  return { success: true }
}

export async function generateBracket(
  _prev: BracketState,
  formData: FormData,
): Promise<BracketState> {
  await requireStaff()
  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Missing tournament.' }

  const admin = createAdminClient()
  const { data: t } = await admin
    .from('tournaments')
    .select('status, format, competition_format, entry_unit')
    .eq('id', id)
    .maybeSingle()
  if (!t) return { error: 'Tournament not found.' }
  if (t.status !== 'registration_closed') return { error: 'The bracket is locked.' }
  if (t.competition_format === 'points_race') {
    return { error: 'This is a points-race tournament — open its stages instead of generating a bracket.' }
  }

  if (t.entry_unit === 'squad') {
    const seededSquads = await seededPaidSquads(admin, id)
    if (seededSquads.length < 2) return { error: 'Need at least 2 complete squads.' }
    if (seededSquads.length > 64) return { error: 'At most 64 squads are supported.' }
    const g = resolveGroupCount(parseGroupsField(formData), seededSquads.length)
    const roundStartDate = parseRoundStartDate(formData)
    const roundGapDays = parseRoundGapDays(formData)
    await admin
      .from('tournaments')
      .update({ round_start_date: roundStartDate, round_gap_days: roundGapDays })
      .eq('id', id)
    try {
      await generate(admin, id, seededSquads, g, t.format, 'squad')
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'Failed to generate the bracket.' }
    }
    revalidateAdmin(id)
    return { success: true }
  }

  const seeded = await seededPaidPlayers(admin, id)
  if (seeded.length < 2) return { error: 'Need at least 2 paid players.' }
  if (seeded.length > 64) return { error: 'At most 64 players are supported.' }

  const g = resolveGroupCount(parseGroupsField(formData), seeded.length)
  const roundStartDate = parseRoundStartDate(formData)
  const roundGapDays = parseRoundGapDays(formData)
  await admin
    .from('tournaments')
    .update({ round_start_date: roundStartDate, round_gap_days: roundGapDays })
    .eq('id', id)
  try {
    await generate(admin, id, seeded, g, t.format)
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Failed to generate the bracket.' }
  }
  revalidateAdmin(id)
  return { success: true }
}

export async function publishBracket(
  _prev: BracketState,
  formData: FormData,
): Promise<BracketState> {
  await requireStaff()
  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Missing tournament.' }

  const admin = createAdminClient()
  const { data: t } = await admin
    .from('tournaments')
    .select('status, slug, title, entry_unit, format')
    .eq('id', id)
    .maybeSingle()
  if (!t) return { error: 'Tournament not found.' }
  if (t.status !== 'registration_closed')
    return { error: 'Only a finalized bracket can be published.' }

  // A paid squad registrant with no seat (the odd player out of the draw)
  // would get "Bracket is live!" but no fixture. Make the admin resolve them —
  // move into a squad with room, or refund — before the bracket goes live.
  if (t.entry_unit === 'squad') {
    const [{ data: paid }, { data: seated }] = await Promise.all([
      admin
        .from('tournament_registrations')
        .select('player_id')
        .eq('tournament_id', id)
        .eq('payment_status', 'paid')
        .eq('status', 'active'),
      admin.from('squad_members').select('player_id').eq('tournament_id', id),
    ])
    const unplaced = unplacedPlayerIds(
      (paid ?? []).map((r) => r.player_id as string),
      (seated ?? []).map((r) => r.player_id as string),
    )
    if (unplaced.length > 0) {
      return {
        error: `${unplaced.length} paid player${unplaced.length === 1 ? ' is' : 's are'} not in a squad. Move them into a squad or refund them on the Squads page before publishing.`,
      }
    }
  }

  const { count } = await admin
    .from('matches')
    .select('*', { count: 'exact', head: true })
    .eq('tournament_id', id)
  if (!count) return { error: 'Generate a bracket before publishing.' }

  if (t.format === 'intergroup') {
    const entrants = await loadSideEntrants(admin, id, await seededPaidPlayers(admin, id))
    const { data: drawn, error: drawnErr } = await admin
      .from('matches')
      .select('player_a_id, player_b_id')
      .eq('tournament_id', id)
    if (drawnErr) return { error: 'Could not check the draw. Please try again.' }
    if (!drawMatchesSides(entrants, drawn ?? [])) {
      return { error: 'Sides or entrants changed since the draw. Re-roll the draw before publishing.' }
    }
  }

  await admin.from('tournaments').update({ status: 'active' }).eq('id', id)

  const { data: publishedMatches } = await admin
    .from('matches')
    .select('id, player_a_id, player_b_id, team_a_id, team_b_id, scheduled_at, is_full_day')
    .eq('tournament_id', id)
  await notifyNewFixtures(
    admin,
    (publishedMatches ?? []).map((m) => ({
      id: m.id,
      tournamentId: id,
      playerAId: m.player_a_id as string,
      playerBId: m.player_b_id,
      teamAId: m.team_a_id,
      teamBId: m.team_b_id,
      scheduledAt: m.scheduled_at,
      isFullDay: m.is_full_day,
    })),
  )

  // Separate from the per-match match_assigned notification above —
  // bracket_released tells every registered player their tournament's
  // bracket is live, including anyone whose first match is a bye and so
  // never received a match_assigned notification.
  const registeredPlayers = await seededPaidPlayers(admin, id)
  for (const playerId of registeredPlayers) {
    void notifyBoth(playerId, { type: 'bracket_released', tournament: t.title }, 'bracket_released', {
      link: `/tournaments/${t.slug}/bracket`,
    })
  }

  revalidateAdmin(id)
  revalidatePath(`/tournaments/${t.slug}`)
  revalidatePath(`/tournaments/${t.slug}/bracket`)
  return { success: true }
}
