import type { createAdminClient } from '@/lib/supabase/admin'
import { isSide, sideDisplayName, type Side } from './sides'

type Admin = ReturnType<typeof createAdminClient>

export interface SideBadgeInfo {
  username: string
  side: Side
  sideName: string
}

export interface SideTotals {
  a: number
  b: number
}

// Points per side (3 win, 1 draw) from the confirmed matches, not the table
// rows: a substituted player loses their row, but their side keeps what they
// won. Null until a match has been confirmed, so the banner never opens on 0 : 0.
export function computeSideTotals(
  completed: {
    score_a: number | null
    score_b: number | null
    playerA: { username?: string | null }
    playerB: { username?: string | null }
  }[],
  sideByUsername: ReadonlyMap<string, Side>,
): SideTotals | null {
  if (completed.length === 0) return null
  const totals = { a: 0, b: 0 }
  const add = (username: string | null | undefined, points: number) => {
    const side = sideByUsername.get(username ?? '')
    if (side) totals[side] += points
  }
  for (const m of completed) {
    if (m.score_a == null || m.score_b == null) continue
    add(m.playerA.username, m.score_a > m.score_b ? 3 : m.score_a === m.score_b ? 1 : 0)
    add(m.playerB.username, m.score_b > m.score_a ? 3 : m.score_a === m.score_b ? 1 : 0)
  }
  return totals
}

// What the public bracket page needs to badge the players it already shows.
// Registrations are private to the player and staff, so this reads with the
// service role and hands back only username, side letter and side name. Pass
// only the ids of players who appear on the page.
export async function loadSideBadges(
  admin: Admin,
  tournamentId: string,
  playerIds: string[],
): Promise<{ names: { a: string; b: string }; badges: Record<string, SideBadgeInfo> }> {
  const [{ data: t }, { data: regs }, { data: profiles }] = await Promise.all([
    admin.from('tournaments').select('side_a_name, side_b_name').eq('id', tournamentId).maybeSingle(),
    admin.from('tournament_registrations').select('player_id, side').eq('tournament_id', tournamentId).in('player_id', playerIds),
    admin.from('profiles').select('id, username').in('id', playerIds),
  ])
  const sideNames = { side_a_name: t?.side_a_name ?? null, side_b_name: t?.side_b_name ?? null }
  const names = { a: sideDisplayName('a', sideNames), b: sideDisplayName('b', sideNames) }
  const usernameById = new Map((profiles ?? []).map((p) => [p.id, p.username]))

  const badges: Record<string, SideBadgeInfo> = {}
  for (const r of regs ?? []) {
    const username = usernameById.get(r.player_id)
    if (username && isSide(r.side)) badges[username] = { username, side: r.side, sideName: names[r.side] }
  }
  return { names, badges }
}
