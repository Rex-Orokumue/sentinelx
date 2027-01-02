import type { createAdminClient } from '@/lib/supabase/admin'
import { sideName, type SquadRef } from './sides'
import { effectiveDeadline } from './deadlines'
import { deriveWalkoverProposal, type WalkoverProposal } from './walkover-proposal'

type Admin = ReturnType<typeof createAdminClient>
type Name = { display_name: string | null; username: string | null } | null

type Row = {
  id: string
  status: string
  scheduled_at: string | null
  play_by: string | null
  agreed_at?: string | null
  player_a_id: string | null
  player_b_id: string | null
  team_a_id: string | null
  team_b_id: string | null
  walkover_proposed_side: string | null
  walkover_proposed_reason: string | null
  player_a: Name
  player_b: Name
  team_a: SquadRef
  team_b: SquadRef
  match_results: { count: number }[]
}

const COLUMNS =
  'id, status, scheduled_at, play_by, agreed_at, player_a_id, player_b_id, team_a_id, team_b_id, ' +
  'walkover_proposed_side, walkover_proposed_reason, ' +
  'player_a:profiles!matches_player_a_id_fkey(display_name, username), ' +
  'player_b:profiles!matches_player_b_id_fkey(display_name, username), ' +
  'team_a:squads!matches_team_a_id_fkey(id, name), team_b:squads!matches_team_b_id_fkey(id, name), ' +
  'match_results(count)'

const deadlineOf = (m: Row) => effectiveDeadline({ playBy: m.play_by, scheduledAt: m.scheduled_at, agreedAt: m.agreed_at })
const stillOpen = (m: Row) => {
  const deadline = deadlineOf(m)
  return !!deadline && new Date(deadline).getTime() > Date.now()
}

export type Evidence = { proposal: WalkoverProposal | null; nameA: string; nameB: string; row: Row }

async function evidenceFromRows(admin: Admin, rows: Row[]): Promise<Map<string, Evidence>> {
  if (rows.length === 0) return new Map()
  const ids = rows.map((r) => r.id)
  const squadIds = rows.flatMap((r) => [r.team_a_id, r.team_b_id]).filter((id): id is string => !!id)
  const [checkInRead, reportRead, memberRead] = await Promise.all([
    admin.from('match_check_ins').select('match_id, player_id').in('match_id', ids),
    admin.from('match_noshow_reports').select('match_id, reported_side, responded_at').in('match_id', ids),
    squadIds.length
      ? admin.from('squad_members').select('squad_id, player_id').in('squad_id', squadIds)
      : Promise.resolve({ data: [] as { squad_id: string; player_id: string }[], error: null }),
  ])

  // A failed read must not look like "nobody checked in": that would blame a player who was there.
  const failed = [checkInRead, reportRead, memberRead].find((r) => r.error)
  if (failed?.error) throw new Error(`walkover evidence unreadable: ${failed.error.message}`)
  const checkIns = checkInRead.data
  const reports = reportRead.data
  const members = memberRead.data

  return new Map(
    rows.map((m) => {
      const present = (playerId: string | null, teamId: string | null) =>
        (checkIns ?? []).some(
          (c) =>
            c.match_id === m.id &&
            (c.player_id === playerId || (members ?? []).some((s) => s.squad_id === teamId && s.player_id === c.player_id)),
        )
      const proposal = stillOpen(m) ? null : deriveWalkoverProposal({
        status: m.status,
        hasSubmission: (m.match_results?.[0]?.count ?? 0) > 0,
        checkedInA: present(m.player_a_id, m.team_a_id),
        checkedInB: present(m.player_b_id, m.team_b_id),
        reports: (reports ?? [])
          .filter((r) => r.match_id === m.id)
          .map((r) => ({ reportedSide: r.reported_side as 'a' | 'b', respondedAt: r.responded_at })),
      })
      return [m.id, { proposal, nameA: sideName(m.player_a, m.team_a), nameB: sideName(m.player_b, m.team_b), row: m }]
    }),
  )
}

const hasBothSides = (m: Row) => !!(m.player_a_id || m.team_a_id) && !!(m.player_b_id || m.team_b_id)

export async function walkoverEvidence(admin: Admin, matchIds: string[]): Promise<Map<string, Evidence>> {
  if (matchIds.length === 0) return new Map()
  const { data } = await admin.from('matches').select(COLUMNS).in('id', matchIds)
  return evidenceFromRows(admin, ((data ?? []) as unknown as Row[]).filter(hasBothSides))
}

// Writes the suggestion on flagged, unplayed fixtures past their deadline. It
// only ever touches the three proposal columns: an admin confirms a result.
export async function proposeWalkovers(admin: Admin, tournamentId?: string): Promise<{ proposed: number }> {
  let query = admin.from('matches').select(COLUMNS).in('status', ['scheduled', 'live']).not('noshow_flagged_at', 'is', null)
  if (tournamentId) query = query.eq('tournament_id', tournamentId)
  const { data } = await query

  const now = Date.now()
  const due = ((data ?? []) as unknown as Row[]).filter((m) => {
    const deadline = deadlineOf(m)
    return hasBothSides(m) && !!deadline && new Date(deadline).getTime() <= now
  })

  let proposed = 0
  for (const { proposal, row } of Array.from((await evidenceFromRows(admin, due)).values())) {
    if (!proposal || (proposal.side === row.walkover_proposed_side && proposal.reason === row.walkover_proposed_reason)) continue
    // Re-check the match is still unplayed at the moment of writing.
    const { data: written, error } = await admin
      .from('matches')
      .update({
        walkover_proposed_side: proposal.side,
        walkover_proposed_reason: proposal.reason,
        walkover_proposed_at: new Date().toISOString(),
      })
      .eq('id', row.id)
      .in('status', ['scheduled', 'live'])
      .select('id')
    if (error) throw new Error(`could not save a walkover proposal: ${error.message}`)
    if (written?.length) proposed += 1
  }
  return { proposed }
}
