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

// Points per side from the general table's rows. Null until a match has been
// confirmed, so the banner never opens on 0 : 0.
export function computeSideTotals(
  rows: { username?: string | null; points: number; played: number }[],
  sideByUsername: ReadonlyMap<string, Side>,
): SideTotals | null {
  if (!rows.some((r) => r.played > 0)) return null
  const totals = { a: 0, b: 0 }
  for (const r of rows) {
    const side = sideByUsername.get(r.username ?? '')
    if (side) totals[side] += r.points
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
