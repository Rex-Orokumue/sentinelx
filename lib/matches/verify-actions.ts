'use server'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireStaff } from '@/lib/admin/auth'
import { confirmScoreSchema } from './verify-schema'
import { computeGroupStats, collectAdvancers, type GroupMatchResult } from '@/lib/tournaments/results'
import {
  matchWinnerId,
  roundResolved,
  pairWinners,
  nextRoundName,
  thirdPlacePair,
  type AdvanceMatch,
} from '@/lib/tournaments/advancement'
import { knockoutRound1 } from '@/lib/tournaments/draw'
import { isLeagueTableFormat } from '@/lib/tournaments/formats'
import { nextRoundScheduledAt } from '@/lib/tournaments/round-schedule'
import { sortStandings, type MembershipInput } from '@/lib/tournaments/standings'
import { syncMatchEvents } from '@/lib/scoring/apply'
import { notify } from '@/lib/notifications/notify'
import { notifyBoth } from '@/lib/notifications/send'
import { resultKey } from '@/lib/notifications/keys'
import { notifyNewFixtures } from '@/lib/notifications/fixture-created'
import { notifyStaff } from '@/lib/admin/staff'
import { resultNotification } from '@/lib/admin/notification-copy'
import { creditWallet } from '@/lib/wallet/service'
import { splitPrizeAcrossRoster } from '@/lib/tournaments/prize-split'
import { squadRosterIds, matchRosters } from '@/lib/tournaments/squad-roster'
import { settleMatchWagers, refundMatchWagers } from '@/lib/wagers/settle'
import { revalidateAll, revalidateThirdPlaceCredit } from './revalidate'
import { awardSeasonPoints } from './season-points'
import { sideName } from './sides'
import { awardMatchEconomy } from './economy-hooks'
import { onMatchConfirmed } from '@/lib/community/feed-hooks'
import { revalidatePath } from 'next/cache'

export type VerifyState = { error?: string; success?: boolean } | undefined
type Admin = ReturnType<typeof createAdminClient>

function firstStr<T>(x: T | T[] | null): T | null {
  return Array.isArray(x) ? x[0] ?? null : x
}

// Rewrites one group's denormalized standings from its completed matches, and
// nothing else. Split out from recomputeGroupAndMaybeAdvance so callers that
// only want the table refreshed — the admin "Recompute standings" action, and
// a substitution — cannot accidentally trigger knockout generation as a side
// effect. Safe to run at any time: it is a pure function of the matches.
export async function recomputeGroupStats(admin: Admin, groupId: string): Promise<void> {
  const { data: members } = await admin.from('group_memberships').select('player_id, team_id').eq('group_id', groupId)
  const rows = members ?? []
  // A group is either all-player or all-team rows, never mixed
  // (group_memberships_kind, Phase 1 schema) — one row's team_id tells us
  // which this group is.
  const isTeamGroup = rows.some((r) => r.team_id != null)
  const entityIds = isTeamGroup
    ? rows.map((r) => r.team_id).filter((id): id is string => id != null)
    : rows.map((r) => r.player_id).filter((id): id is string => id != null)

  const { data: gm } = await admin
    .from('matches')
    .select('player_a_id, player_b_id, team_a_id, team_b_id, score_a, score_b')
    .eq('group_id', groupId)
    .eq('status', 'completed')
  const results: GroupMatchResult[] = (gm ?? [])
    .map((r) => ({
      playerAId: isTeamGroup ? r.team_a_id : r.player_a_id,
      playerBId: isTeamGroup ? r.team_b_id : r.player_b_id,
      scoreA: r.score_a,
      scoreB: r.score_b,
    }))
    .filter(
      (r): r is { playerAId: string; playerBId: string; scoreA: number; scoreB: number } =>
        r.playerAId != null && r.playerBId != null && r.scoreA != null && r.scoreB != null,
    )

  for (const s of computeGroupStats(entityIds, results)) {
    const query = admin
      .from('group_memberships')
      .update({
        points: s.points,
        wins: s.wins,
        draws: s.draws,
        losses: s.losses,
        goals_for: s.goalsFor,
        goals_against: s.goalsAgainst,
      })
      .eq('group_id', groupId)
    await (isTeamGroup ? query.eq('team_id', s.playerId) : query.eq('player_id', s.playerId))
  }
}

// Recompute one group's standings, then generate the knockout stage if the group stage is done.
export async function recomputeGroupAndMaybeAdvance(
  admin: Admin,
  tournamentId: string,
  groupId: string,
): Promise<void> {
  await recomputeGroupStats(admin, groupId)

  const { data: tour } = await admin
    .from('tournaments')
    .select('format, manual_knockout_pairing, entry_unit')
    .eq('id', tournamentId)
    .maybeSingle()
  if (isLeagueTableFormat(tour?.format)) {
    const { count: rrRemaining } = await admin
      .from('matches')
      .select('*', { count: 'exact', head: true })
      .eq('tournament_id', tournamentId)
      .neq('status', 'completed')
    if (rrRemaining && rrRemaining > 0) return
    const { data: claimed } = await admin
      .from('tournaments')
      .update({ status: 'completed' })
      .eq('id', tournamentId)
      .neq('status', 'completed')
      .select('id')
    if (!claimed || claimed.length === 0) return
    await awardSeasonPoints(admin, tournamentId)
    return
  }

  // Manual knockout pairing: hold the first knockout round for the admin to
  // arrange on the bracket page (createKnockoutRound). Standings above are
  // already refreshed; nothing else to do here.
  if (tour?.manual_knockout_pairing) return

  // Generate the knockout stage once ALL group matches are complete and none exists yet.
  const { count: remaining } = await admin
    .from('matches')
    .select('*', { count: 'exact', head: true })
    .eq('tournament_id', tournamentId)
    .eq('round', 'group')
    .neq('status', 'completed')
  if (remaining && remaining > 0) return
  const { count: knockout } = await admin
    .from('matches')
    .select('*', { count: 'exact', head: true })
    .eq('tournament_id', tournamentId)
    .neq('round', 'group')
  if (knockout && knockout > 0) return

  // recomputeGroupAndMaybeAdvance only ever runs for head-to-head matches
  // (points-race tournaments never write to `matches` at all) — so
  // entry_unit='squad' here can only mean a team-vs-team tournament.
  const isTeamTournament = tour?.entry_unit === 'squad'

  const { data: groups } = await admin
    .from('groups')
    .select('id')
    .eq('tournament_id', tournamentId)
    .order('name')
  const standingsPerGroup: { playerId: string; advancing: boolean }[][] = []
  for (const g of groups ?? []) {
    const { data: mem } = await admin
      .from('group_memberships')
      .select('player_id, team_id, wins, draws, losses, goals_for, goals_against, points')
      .eq('group_id', g.id)
    const rows: MembershipInput[] = (mem ?? [])
      .map((r) => ({ id: isTeamTournament ? r.team_id : r.player_id, r }))
      .filter((x): x is { id: string; r: NonNullable<typeof mem>[number] } => x.id != null)
      .map(({ id, r }) => ({
        playerId: id,
        name: '',
        wins: r.wins,
        draws: r.draws,
        losses: r.losses,
        goalsFor: r.goals_for,
        goalsAgainst: r.goals_against,
        points: r.points,
      }))
    standingsPerGroup.push(sortStandings(rows))
  }
  const advancers = collectAdvancers(standingsPerGroup)
  if (advancers.length < 2) return
  const { round, matches, byePlayerIds } = knockoutRound1(advancers)
  const roundDate = await nextRoundScheduledAt(admin, tournamentId)
  const schedule = roundDate ? { scheduled_at: roundDate, is_full_day: true } : {}
  const sideCols = (a: string, b: string | null) =>
    isTeamTournament ? { team_a_id: a, team_b_id: b } : { player_a_id: a, player_b_id: b }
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
  if (rows.length > 0) {
    const { data: inserted } = await admin
      .from('matches')
      .insert(rows)
      .select('id, player_a_id, player_b_id, team_a_id, team_b_id, scheduled_at, is_full_day')
    // A player row and a team row are mutually exclusive per match (the DB's
    // matches_side_a_kind/matches_side_b_kind CHECK) — notifyNewFixtures
    // branches on whichever pair is populated.
    await notifyNewFixtures(
      admin,
      (inserted ?? []).map((m) => ({
        id: m.id,
        tournamentId,
        playerAId: m.player_a_id as string,
        playerBId: m.player_b_id,
        teamAId: m.team_a_id,
        teamBId: m.team_b_id,
        scheduledAt: m.scheduled_at,
        isFullDay: m.is_full_day,
      })),
    )
  }
}

// Create the next knockout round once the current round is fully resolved.
export async function advanceKnockout(admin: Admin, tournamentId: string, round: string): Promise<void> {
  // Manual knockout pairing: the admin arranges the next round on the bracket
  // page (createKnockoutRound) — never auto-generate it.
  const { data: t } = await admin
    .from('tournaments')
    .select('manual_knockout_pairing')
    .eq('id', tournamentId)
    .maybeSingle()
  if (t?.manual_knockout_pairing) return

  const { data: roundMatches } = await admin
    .from('matches')
    .select('status, score_a, score_b, player_a_id, player_b_id, team_a_id, team_b_id')
    .eq('tournament_id', tournamentId)
    .eq('round', round)
  const rm = (roundMatches ?? []) as AdvanceMatch[]
  if (!roundResolved(rm)) return
  const nr = nextRoundName(round)
  if (nr === null) return // final: tournament completion handled by the caller
  const { count: existing } = await admin
    .from('matches')
    .select('*', { count: 'exact', head: true })
    .eq('tournament_id', tournamentId)
    .eq('round', nr)
  if (existing && existing > 0) return

  const isTeamRound = rm.some((m) => m.team_a_id || m.team_b_id)
  const byeWinners = rm
    .filter((m) => m.status === 'bye')
    .map((m) => matchWinnerId(m))
    .filter(Boolean) as string[]
  const matchWinners = rm
    .filter((m) => m.status === 'completed')
    .map((m) => matchWinnerId(m))
    .filter(Boolean) as string[]
  const { pairs, leftover } = pairWinners(byeWinners, matchWinners)
  if (pairs.length === 0 && !leftover) return
  const roundDate = await nextRoundScheduledAt(admin, tournamentId)
  const schedule = roundDate ? { scheduled_at: roundDate, is_full_day: true } : {}
  const sideCols = (a: string, b: string | null) =>
    isTeamRound ? { team_a_id: a, team_b_id: b } : { player_a_id: a, player_b_id: b }
  const { data: inserted } = await admin
    .from('matches')
    .insert([
      ...pairs.map(([a, b]) => ({
        tournament_id: tournamentId,
        round: nr,
        group_id: null,
        status: 'scheduled',
        ...sideCols(a, b),
        ...schedule,
      })),
      ...(leftover
        ? [
            {
              tournament_id: tournamentId,
              round: nr,
              group_id: null,
              status: 'bye',
              ...sideCols(leftover, null),
              ...schedule,
            },
          ]
        : []),
    ])
    .select('id, player_a_id, player_b_id, team_a_id, team_b_id, scheduled_at, is_full_day')
  await notifyNewFixtures(
    admin,
    (inserted ?? []).map((m) => ({
      id: m.id,
      tournamentId,
      playerAId: m.player_a_id as string,
      playerBId: m.player_b_id,
      teamAId: m.team_a_id,
      teamBId: m.team_b_id,
      scheduledAt: m.scheduled_at,
      isFullDay: m.is_full_day,
    })),
  )
}

// Create the 3rd place match from the two semifinal losers, once both semis
// are decisively completed. Idempotent — a tournament ends up with at most
// one third_place row, whether it comes from here or from the admin
// manual-credit path (creditThirdPlace, below).
async function createThirdPlaceMatch(admin: Admin, tournamentId: string): Promise<void> {
  const { data: semis } = await admin
    .from('matches')
    .select('status, score_a, score_b, player_a_id, player_b_id, team_a_id, team_b_id')
    .eq('tournament_id', tournamentId)
    .eq('round', 'semi_final')
  const semiRows = (semis ?? []) as AdvanceMatch[]
  const pair = thirdPlacePair(semiRows)
  if (!pair) return

  const { count: existing } = await admin
    .from('matches')
    .select('*', { count: 'exact', head: true })
    .eq('tournament_id', tournamentId)
    .eq('round', 'third_place')
  if (existing && existing > 0) return

  const isTeamRound = semiRows.some((m) => m.team_a_id || m.team_b_id)
  const sideCols = isTeamRound ? { team_a_id: pair[0], team_b_id: pair[1] } : { player_a_id: pair[0], player_b_id: pair[1] }
  const roundDate = await nextRoundScheduledAt(admin, tournamentId)
  const schedule = roundDate ? { scheduled_at: roundDate, is_full_day: true } : {}
  const { data: inserted } = await admin
    .from('matches')
    .insert({
      tournament_id: tournamentId,
      round: 'third_place',
      group_id: null,
      status: 'scheduled',
      ...sideCols,
      ...schedule,
    })
    .select('id, player_a_id, player_b_id, team_a_id, team_b_id, scheduled_at, is_full_day')
  await notifyNewFixtures(
    admin,
    (inserted ?? []).map((m) => ({
      id: m.id,
      tournamentId,
      playerAId: m.player_a_id as string,
      playerBId: m.player_b_id,
      teamAId: m.team_a_id,
      teamBId: m.team_b_id,
      scheduledAt: m.scheduled_at,
      isFullDay: m.is_full_day,
    })),
  )
}

// Claims the tournament's completion atomically and, exactly once per
// tournament, credits the winner's prize and awards season points. Shared
// by confirmResult and both no-show resolution paths (noshow-actions.ts) —
// any of the three can be the call that resolves a grand final. Gated on
// round === 'final' explicitly, not "nextRoundName(round) === null" —
// 'third_place' also returns null from nextRoundName (deliberately outside
// ROUND_ORDER's progression chain), so that check would wrongly fire when
// the bronze match gets resolved via a no-show too.
export async function completeTournamentIfFinal(
  admin: Admin,
  tournamentId: string,
  round: string,
  finalMatch: AdvanceMatch,
): Promise<void> {
  if (round !== 'final') return

  const { data: claimed } = await admin
    .from('tournaments')
    .update({ status: 'completed' })
    .eq('id', tournamentId)
    .neq('status', 'completed')
    .select('id, prize_pool, prize_second, prize_third')
  if (!claimed || claimed.length === 0) return

  // Winner-take-all when no split is configured (prize_second/prize_third
  // both null, every tournament today) — otherwise the winner gets the
  // pool minus the configured 2nd/3rd shares, and the final's loser gets
  // prize_second. 3rd place is credited separately, off the third-place
  // match's own resolution (see creditThirdPlacePrize below) — the final
  // and the third-place match can resolve in either order, so this
  // function never touches prize_third itself.
  const winnerId = matchWinnerId(finalMatch)
  const prizePool = claimed[0]?.prize_pool ?? 0
  const prizeSecond = claimed[0]?.prize_second ?? 0
  const prizeThird = claimed[0]?.prize_third ?? 0
  const firstPrize = prizePool - prizeSecond - prizeThird
  const isTeamFinal = !!(finalMatch.team_a_id || finalMatch.team_b_id)

  if (winnerId && isTeamFinal) {
    // Team final: split first (and, if configured, second) prize evenly
    // across each squad's roster (spec §8) rather than crediting the squad
    // id directly — squads have no wallet of their own.
    if (firstPrize > 0) {
      const winningRoster = await squadRosterIds(admin, winnerId)
      for (const share of splitPrizeAcrossRoster(firstPrize, winningRoster)) {
        if (share.amountNaira > 0) await creditWallet(admin, share.playerId, share.amountNaira, 'prize', tournamentId)
      }
    }
    if (prizeSecond > 0) {
      const loserId = winnerId === finalMatch.team_a_id ? finalMatch.team_b_id : finalMatch.team_a_id
      if (loserId) {
        const losingRoster = await squadRosterIds(admin, loserId)
        for (const share of splitPrizeAcrossRoster(prizeSecond, losingRoster)) {
          if (share.amountNaira > 0) await creditWallet(admin, share.playerId, share.amountNaira, 'prize', tournamentId)
        }
      }
    }
  } else if (winnerId) {
    if (firstPrize > 0) await creditWallet(admin, winnerId, firstPrize, 'prize', tournamentId)
    if (prizeSecond > 0) {
      const loserId = winnerId === finalMatch.player_a_id ? finalMatch.player_b_id : finalMatch.player_a_id
      if (loserId) await creditWallet(admin, loserId, prizeSecond, 'prize', tournamentId)
    }
  }
  await awardSeasonPoints(admin, tournamentId)
}

// Credits prize_third to whoever won the third-place match, exactly once.
// Called from confirmResult (a real third-place match was played) and from
// creditThirdPlace (the admin manual-credit path, below) — two independent
// call sites, so the guard is an atomic claim on the tournament row itself
// (third_place_prize_credited), the same idiom completeTournamentIfFinal
// uses via tournaments.status, rather than a check-then-update.
export async function creditThirdPlacePrize(
  admin: Admin,
  tournamentId: string,
  winnerId: string,
  isTeam = false,
): Promise<void> {
  const { data: claimed } = await admin
    .from('tournaments')
    .update({ third_place_prize_credited: true })
    .eq('id', tournamentId)
    .eq('third_place_prize_credited', false)
    .select('id, prize_third')
  if (!claimed || claimed.length === 0) return
  const prizeThird = claimed[0]?.prize_third ?? 0
  if (prizeThird <= 0) return
  if (isTeam) {
    const roster = await squadRosterIds(admin, winnerId)
    for (const share of splitPrizeAcrossRoster(prizeThird, roster)) {
      if (share.amountNaira > 0) await creditWallet(admin, share.playerId, share.amountNaira, 'prize', tournamentId)
    }
    return
  }
  await creditWallet(admin, winnerId, prizeThird, 'prize', tournamentId)
}

export async function confirmResult(_prev: VerifyState, formData: FormData): Promise<VerifyState> {
  const ctx = await requireStaff()
  const id = String(formData.get('id') ?? '')
  if (!id) return { error: 'Missing match.' }
  const parsed = confirmScoreSchema.safeParse({
    scoreA: formData.get('scoreA'),
    scoreB: formData.get('scoreB'),
  })
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  const { scoreA, scoreB } = parsed.data

  const admin = createAdminClient()
  const { data: m } = await admin
    .from('matches')
    .select('id, status, round, group_id, tournament_id, player_a_id, player_b_id, team_a_id, team_b_id, tournament:tournaments(status, slug, prize_pool)')
    .eq('id', id)
    .maybeSingle()
  if (!m) return { error: 'Match not found.' }
  const isKnockout = m.round !== 'group'
  if (isKnockout && scoreA === scoreB) return { error: 'A knockout match cannot end in a draw.' }
  // closeTournamentWithoutWinner leaves the final 'disputed' on a completed
  // tournament. Confirming it now would crown a champion the prize/reward run
  // already skipped, so refuse. Re-confirming an already-'completed' final
  // (a score correction) is unaffected — only a still-disputed one is blocked.
  const tourn = firstStr(m.tournament as { status: string } | { status: string }[] | null)
  if (m.round === 'final' && m.status === 'disputed' && tourn?.status === 'completed') {
    return { error: 'This tournament was closed without a winner, so its final can no longer be confirmed.' }
  }

  const { error: upErr } = await admin
    .from('matches')
    // resolution: null clears any prior 'walkover'/'no_show_draw' tag — a
    // normally confirmed result supersedes it. Without this, matchEventsFor
    // (lib/scoring/events.ts) keeps branching on the stale resolution and
    // penalizes both players -10 regardless of the real score just entered.
    .update({
      score_a: scoreA,
      score_b: scoreB,
      status: 'completed',
      resolution: null,
      completed_at: new Date().toISOString(),
    })
    .eq('id', id)
  if (upErr) return { error: 'Could not save the result. Please try again.' }

  if (scoreA === scoreB) {
    // Knockout matches can't reach this point in a draw (rejected above) —
    // this only fires for a group-stage draw, a push with no side to
    // redistribute the wager pool to.
    await refundMatchWagers(admin, id)
  }

  await admin
    .from('match_results')
    .update({ status: 'verified', verified: true, verified_by: ctx.userId, verified_at: new Date().toISOString() })
    .eq('match_id', id)

  const t = firstStr(
    m.tournament as
      | { status: string; slug: string; prize_pool: number }
      | { status: string; slug: string; prize_pool: number }[]
      | null,
  )
  const slug = t?.slug ?? ''

  if (!isKnockout && m.group_id) {
    await recomputeGroupAndMaybeAdvance(admin, m.tournament_id, m.group_id)
  } else if (isKnockout) {
    await advanceKnockout(admin, m.tournament_id, m.round)
    if (m.round === 'semi_final') {
      await createThirdPlaceMatch(admin, m.tournament_id)
    }
    await completeTournamentIfFinal(admin, m.tournament_id, m.round, {
      status: 'completed',
      score_a: scoreA,
      score_b: scoreB,
      player_a_id: m.player_a_id,
      player_b_id: m.player_b_id,
      team_a_id: m.team_a_id,
      team_b_id: m.team_b_id,
    })
    if (m.round === 'third_place') {
      const isTeam = !!(m.team_a_id || m.team_b_id)
      const winnerId = matchWinnerId({
        status: 'completed',
        score_a: scoreA,
        score_b: scoreB,
        player_a_id: m.player_a_id,
        player_b_id: m.player_b_id,
        team_a_id: m.team_a_id,
        team_b_id: m.team_b_id,
      })
      if (winnerId) await creditThirdPlacePrize(admin, m.tournament_id, winnerId, isTeam)
    }
  }

  await syncMatchEvents(admin, id)
  await awardMatchEconomy(admin, id)

  // Feed §10: match_result auto-post + weekly challenge progress. Coin
  // wagering §5 step 3: settle wagers pro-rata. Both explicitly
  // non-blocking — the result confirmation above has already committed, and
  // a feed/challenge/wager hiccup must never surface as a failed result confirm.
  try {
    await onMatchConfirmed(admin, id)
    revalidatePath('/community')
  } catch (err) {
    console.error('[confirmResult] onMatchConfirmed failed (non-blocking)', { matchId: id, err })
  }
  if (scoreA !== scoreB) {
    try {
      const winnerId = scoreA > scoreB ? m.player_a_id : m.player_b_id
      if (winnerId) await settleMatchWagers(admin, id, winnerId)
    } catch (err) {
      console.error('[confirmResult] settleMatchWagers failed (non-blocking)', { matchId: id, err })
    }
  }

  type NameRef =
    | { display_name: string | null; username: string | null }
    | { display_name: string | null; username: string | null }[]
    | null
  type SquadRef = { name: string } | { name: string }[] | null
  type NdRow = {
    player_a_id: string | null
    player_b_id: string | null
    team_a_id: string | null
    team_b_id: string | null
    player_a: NameRef
    player_b: NameRef
    team_a: SquadRef
    team_b: SquadRef
    tournament: { title: string } | { title: string }[] | null
  }
  const { data: ndRaw } = await admin
    .from('matches')
    .select(
      'player_a_id, player_b_id, team_a_id, team_b_id, ' +
        'player_a:profiles!matches_player_a_id_fkey(display_name, username), ' +
        'player_b:profiles!matches_player_b_id_fkey(display_name, username), ' +
        'team_a:squads!matches_team_a_id_fkey(name), ' +
        'team_b:squads!matches_team_b_id_fkey(name), ' +
        'tournament:tournaments(title)',
    )
    .eq('id', id)
    .maybeSingle()
  const nd = (ndRaw ?? null) as unknown as NdRow | null
  if (nd) {
    const nameOf = (x: NameRef) => {
      const r = Array.isArray(x) ? x[0] ?? null : x
      return r?.display_name ?? r?.username ?? 'Player'
    }
    const squadNameOf = (x: SquadRef) => {
      const r = Array.isArray(x) ? x[0] ?? null : x
      return r?.name ?? 'Squad'
    }
    const tRef = nd.tournament
    const title = (Array.isArray(tRef) ? tRef[0]?.title : tRef?.title) ?? 'the tournament'
    const isTeam = !!(nd.team_a_id || nd.team_b_id)
    const a = isTeam ? squadNameOf(nd.team_a) : nameOf(nd.player_a)
    const b = isTeam ? squadNameOf(nd.team_b) : nameOf(nd.player_b)

    let recipients: string[]
    if (isTeam) {
      const { rosterA, rosterB } = await matchRosters(admin, nd.team_a_id, nd.team_b_id)
      recipients = [...rosterA, ...rosterB]
    } else {
      recipients = [nd.player_a_id, nd.player_b_id].filter((x): x is string => x != null)
    }

    for (const pid of recipients) {
      await notify({
        type: 'result_confirmed',
        playerId: pid,
        dedupeKey: resultKey(id, pid),
        playerA: a,
        playerB: b,
        scoreA,
        scoreB,
        tournament: title,
      })
      void notifyBoth(
        pid,
        { type: 'result_confirmed', playerA: a, scoreA, scoreB, playerB: b, tournament: title },
        'result_confirmed',
        { link: `/matches/${id}` },
      )
    }
  }

  revalidateAll(m.tournament_id, slug, id)
  return { success: true }
}

export async function disputeResult(_prev: VerifyState, formData: FormData): Promise<VerifyState> {
  const staff = await requireStaff()
  const id = String(formData.get('id') ?? '')
  const note = String(formData.get('note') ?? '').trim()
  if (!id) return { error: 'Missing match.' }
  if (!note) return { error: 'Enter a reason for the dispute.' }

  const admin = createAdminClient()
  type NameRef = { display_name: string | null; username: string | null } | { display_name: string | null; username: string | null }[] | null
  type DisputeMatchRow = {
    id: string
    tournament_id: string
    tournament: { slug: string; title: string } | { slug: string; title: string }[] | null
    player_a: NameRef
    player_b: NameRef
    team_a: { name: string } | { name: string }[] | null
    team_b: { name: string } | { name: string }[] | null
  }
  const { data: mRaw } = await admin
    .from('matches')
    .select(
      'id, tournament_id, tournament:tournaments(slug, title), ' +
        'player_a:profiles!matches_player_a_id_fkey(display_name, username), ' +
        'player_b:profiles!matches_player_b_id_fkey(display_name, username), ' +
        'team_a:squads!matches_team_a_id_fkey(name), ' +
        'team_b:squads!matches_team_b_id_fkey(name)',
    )
    .eq('id', id)
    .maybeSingle()
  const m = (mRaw ?? null) as unknown as DisputeMatchRow | null
  if (!m) return { error: 'Match not found.' }

  const { error } = await admin
    .from('matches')
    // disputed_at is the permanent record that this match was ever disputed: status
    // is overwritten when the admin rules, but a win ruled after a dispute must still
    // be scored without the 'no dispute' bonus (lib/scoring/events.ts).
    .update({ status: 'disputed', admin_note: note, disputed_at: new Date().toISOString() })
    .eq('id', id)
  if (error) return { error: 'Could not save the dispute.' }
  await admin.from('match_results').update({ status: 'disputed' }).eq('match_id', id)

  // Spec §5: "If match result is disputed ... wagers refunded to all
  // bettors." disputeResult only ever runs on a still-scheduled/live match
  // (never on an already-completed one — see review-queue.ts's mutually
  // exclusive bucketing), so any wagers here are still 'pending'; refund is
  // always correct, never a reversal of an already-settled payout.
  await refundMatchWagers(admin, id)

  await syncMatchEvents(admin, id)

  const tRef = Array.isArray(m.tournament) ? m.tournament[0] : m.tournament
  const notification = resultNotification({
    type: 'result_disputed',
    tournamentTitle: tRef?.title ?? 'Tournament',
    playerAName: sideName(m.player_a, m.team_a, 'Player'),
    playerBName: sideName(m.player_b, m.team_b, 'Player'),
    createdAt: new Date().toISOString(),
  })
  void notifyStaff(admin, 'result_disputed', { title: notification.title, body: notification.body, link: notification.link }, staff.userId)

  revalidateAll(m.tournament_id, tRef?.slug ?? '', id)
  return { success: true }
}

export type CreditThirdPlaceState = { error?: string; success?: boolean } | undefined

// Admin escape hatch: credit a player as 3rd place with no match played —
// for a tournament that predates this feature, or whose semifinal round hit
// a bye/forfeit so createThirdPlaceMatch had no legitimate loser pair to use.
// Recorded as a 'bye' match (single player, no opponent) — the same status
// already used elsewhere in this codebase for "this slot resolved with no
// real opponent" — so getThirdPlace (lib/tournaments/bracket.ts) reads it
// identically to a real result, and matchEventsFor (lib/scoring/events.ts)
// generates zero Sentinel Score events for a 'bye', correctly not
// fabricating match-completion or win points for a match that never happened.
export async function creditThirdPlace(
  _prev: CreditThirdPlaceState,
  formData: FormData,
): Promise<CreditThirdPlaceState> {
  await requireStaff()
  const tournamentId = String(formData.get('tournamentId') ?? '')
  const playerId = String(formData.get('playerId') ?? '')
  if (!tournamentId || !playerId) return { error: 'Missing tournament or player.' }

  const admin = createAdminClient()
  const { data: t } = await admin
    .from('tournaments')
    .select('slug, format')
    .eq('id', tournamentId)
    .maybeSingle()
  if (!t) return { error: 'Tournament not found.' }
  if (isLeagueTableFormat(t.format)) {
    return { error: 'A league cup has no third place match. Pay third place from the wallet.' }
  }

  const { count: existing } = await admin
    .from('matches')
    .select('*', { count: 'exact', head: true })
    .eq('tournament_id', tournamentId)
    .eq('round', 'third_place')
  if (existing && existing > 0) {
    return { error: 'A third place result already exists for this tournament.' }
  }

  const { error } = await admin.from('matches').insert({
    tournament_id: tournamentId,
    round: 'third_place',
    group_id: null,
    player_a_id: playerId,
    player_b_id: null,
    status: 'bye',
    completed_at: new Date().toISOString(),
  })
  if (error) return { error: 'Could not save the third place credit.' }

  await creditThirdPlacePrize(admin, tournamentId, playerId)
  revalidateThirdPlaceCredit(tournamentId, t.slug)
  return { success: true }
}
