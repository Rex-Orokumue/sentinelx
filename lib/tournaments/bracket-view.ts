import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/types'
import { sortStandings, type MembershipInput, type StandingRow } from './standings'
import {
  splitFixturesByState,
  orderKnockoutRounds,
  getChampion,
  getThirdPlace,
  type BracketMatch,
} from './bracket'
import { projectBracketRounds, type ProjectedRound } from './bracket-tree'
import { isLeagueTableFormat } from './formats'
import { safeFetchRegistrationFields, pickDisplayValue } from './registration-fields'

// Top two of every group advance (sortStandings' advancingCount default).
const ADVANCE_PER_GROUP = 2

type ProfileRef = { id?: string; username: string | null; display_name: string | null } | null
type SquadRef = { id?: string; name: string } | null
function nameOf(p: ProfileRef): string {
  return p?.display_name ?? p?.username ?? 'TBD'
}
// Exactly one of the player/squad refs is populated (matches_side_a_kind /
// matches_side_b_kind, group_memberships_kind CHECK constraints) — this
// never has to guess which.
function sideRef(player: ProfileRef, playerId: string | null, squad: SquadRef, squadId: string | null): BracketMatch['playerA'] {
  if (squad) return { id: squad.id ?? squadId ?? '', name: squad.name }
  return { id: player?.id ?? playerId ?? '', name: nameOf(player), username: player?.username ?? undefined }
}

export interface BracketView {
  standings: { groupId: string; groupName: string; rows: StandingRow[] }[]
  fixtures: ReturnType<typeof splitFixturesByState>
  rounds: ReturnType<typeof orderKnockoutRounds>
  // The knockout shape this tournament will end up with, so the chart can be
  // drawn with empty slots before those rounds are generated.
  projected: ProjectedRound[]
  champion: BracketMatch['playerA'] | null
  thirdPlace: BracketMatch['playerA'] | null
  // The bronze match itself, for the bracket tree — thirdPlace above is just
  // the winner, for the summary banner.
  thirdPlaceMatch: BracketMatch | null
  hasGroups: boolean
  hasKnockout: boolean
}

// Loads and shapes a tournament's groups, standings, and matches for the bracket
// components. Shared by the public bracket page and the admin bracket page.
export async function loadBracketView(
  supabase: SupabaseClient<Database>,
  tournamentId: string,
  format: string,
): Promise<BracketView> {
  const { data: groups } = await supabase
    .from('groups')
    .select('id, name')
    .eq('tournament_id', tournamentId)
    .order('name')

  const groupIds = (groups ?? []).map((g) => g.id)
  const groupNameById = new Map((groups ?? []).map((g) => [g.id, g.name]))

  const { data: tournamentRow } = await supabase.from('tournaments').select('game_id').eq('id', tournamentId).maybeSingle()
  const bracketFields = tournamentRow
    ? (await safeFetchRegistrationFields(supabase, tournamentRow.game_id)).filter((f) => f.showOnBracket)
    : []

  const [membershipsRes, matchesRes, regsRes] = await Promise.all([
    groupIds.length > 0
      ? supabase
          .from('group_memberships')
          .select(
            'group_id, player_id, team_id, wins, draws, losses, goals_for, goals_against, points, ' +
              'profiles(username, display_name), squads(name)',
          )
          .in('group_id', groupIds)
      : Promise.resolve({ data: [] as unknown[] }),
    supabase
      .from('matches')
      .select(
        'id, round, group_id, status, score_a, score_b, scheduled_at, is_full_day, ' +
          'player_a_id, player_b_id, team_a_id, team_b_id, ' +
          'player_a:profiles!matches_player_a_id_fkey(id, username, display_name), ' +
          'player_b:profiles!matches_player_b_id_fkey(id, username, display_name), ' +
          'team_a:squads!matches_team_a_id_fkey(id, name), ' +
          'team_b:squads!matches_team_b_id_fkey(id, name)',
      )
      .eq('tournament_id', tournamentId),
    supabase.from('tournament_registrations').select('player_id, registration_details').eq('tournament_id', tournamentId),
  ])

  const clubNameByPlayer = new Map(
    ((regsRes.data as { player_id: string; registration_details: Record<string, string> | null }[] | null) ?? []).map((r) => [
      r.player_id,
      pickDisplayValue(r.registration_details, bracketFields),
    ]),
  )

  const allMatches: BracketMatch[] = ((matchesRes.data as unknown[] | null) ?? []).map((raw) => {
    const m = raw as {
      id: string
      round: string
      group_id: string | null
      status: string
      score_a: number | null
      score_b: number | null
      scheduled_at: string | null
      is_full_day: boolean
      player_a_id: string | null
      player_b_id: string | null
      team_a_id: string | null
      team_b_id: string | null
      player_a: ProfileRef
      player_b: ProfileRef
      team_a: SquadRef
      team_b: SquadRef
    }
    return {
      id: m.id,
      round: m.round,
      group_id: m.group_id,
      groupName: m.group_id ? groupNameById.get(m.group_id) ?? null : null,
      status: m.status,
      score_a: m.score_a,
      score_b: m.score_b,
      scheduled_at: m.scheduled_at,
      is_full_day: m.is_full_day,
      playerA: sideRef(m.player_a, m.player_a_id, m.team_a, m.team_a_id),
      playerB: sideRef(m.player_b, m.player_b_id, m.team_b, m.team_b_id),
    }
  })

  const standings = (groups ?? []).map((g) => {
    const rows = ((membershipsRes.data as unknown[] | null) ?? [])
      .filter((raw) => (raw as { group_id: string }).group_id === g.id)
      .map((raw): MembershipInput => {
        const gm = raw as {
          player_id: string | null
          team_id: string | null
          wins: number
          draws: number
          losses: number
          goals_for: number
          goals_against: number
          points: number
          profiles: ProfileRef
          squads: SquadRef
        }
        const side = sideRef(gm.profiles, gm.player_id, gm.squads, gm.team_id)
        return {
          playerId: side.id,
          name: side.name,
          username: side.username,
          clubName: gm.team_id ? null : clubNameByPlayer.get(gm.player_id ?? '') ?? null,
          wins: gm.wins,
          draws: gm.draws,
          losses: gm.losses,
          goalsFor: gm.goals_for,
          goalsAgainst: gm.goals_against,
          points: gm.points,
        }
      })
    return { groupId: g.id, groupName: g.name, rows: sortStandings(rows) }
  })

  const groupMatches = allMatches.filter((m) => m.group_id != null)
  const knockoutMatches = allMatches.filter((m) => m.round !== 'group')
  const rounds = orderKnockoutRounds(knockoutMatches)

  const hasGroups = (groups ?? []).length > 0

  return {
    standings,
    fixtures: splitFixturesByState(groupMatches),
    rounds,
    // Only groups let us know the eventual bracket size up front. A straight
    // knockout has no group stage to qualify out of, so its chart is whatever
    // rounds exist — buildBracketDisplay falls back to that on an empty
    // projection. A league-table tournament never generates a knockout stage
    // at all, regardless of group count, so it's excluded here too.
    projected: hasGroups && !isLeagueTableFormat(format) ? projectBracketRounds((groups ?? []).length * ADVANCE_PER_GROUP) : [],
    champion: getChampion(allMatches),
    thirdPlace: getThirdPlace(allMatches),
    thirdPlaceMatch: allMatches.find((m) => m.round === 'third_place') ?? null,
    hasGroups,
    hasKnockout: rounds.length > 0,
  }
}
