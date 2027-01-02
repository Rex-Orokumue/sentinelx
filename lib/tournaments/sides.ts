// Intergroup cups: which side each entrant plays for. Pure helpers shared by the
// admin panel, the assign action, bracket generation and the public pages.

export type Side = 'a' | 'b'

export function isSide(v: unknown): v is Side {
  return v === 'a' || v === 'b'
}

// One username per line (commas work too), as pasted out of a chat.
export function parseUsernameList(text: string): string[] {
  const seen = new Map<string, string>()
  for (const raw of text.split(/[\n,]/)) {
    const name = raw.trim().replace(/^@/, '')
    if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name)
  }
  return Array.from(seen.values())
}

export interface SideEntrant {
  registrationId: string
  username: string
}

export function matchSideLists(
  textA: string,
  textB: string,
  entrants: SideEntrant[],
): { error: string } | { a: string[]; b: string[]; unmatched: string[] } {
  const listA = parseUsernameList(textA)
  const listB = parseUsernameList(textB)
  const inB = new Set(listB.map((n) => n.toLowerCase()))
  const both = listA.filter((n) => inB.has(n.toLowerCase()))
  if (both.length > 0) return { error: `These names are on both lists: ${both.join(', ')}.` }

  const unmatched: string[] = []
  const match = (names: string[]) => {
    const ids: string[] = []
    for (const name of names) {
      const exact = entrants.find((e) => e.username === name)
      const loose = entrants.filter((e) => e.username.toLowerCase() === name.toLowerCase())
      const hit = exact ?? (loose.length === 1 ? loose[0] : undefined)
      if (hit) ids.push(hit.registrationId)
      else unmatched.push(name)
    }
    return ids
  }
  const a = match(listA)
  const b = match(listB)
  return { a, b, unmatched }
}

export function sidesReadiness(entrants: { username: string; side: string | null }[]): {
  a: number
  b: number
  unassigned: string[]
  problem: string | null
} {
  const a = entrants.filter((e) => e.side === 'a').length
  const b = entrants.filter((e) => e.side === 'b').length
  // Sorted so the message reads the same on every attempt.
  const unassigned = entrants.filter((e) => !isSide(e.side)).map((e) => e.username).sort()
  const problem =
    unassigned.length > 0
      ? `Assign a side to: ${unassigned.join(', ')}.`
      : a === 0 || b === 0
        ? 'Both sides need at least one player.'
        : null
  return { a, b, unassigned, problem }
}

// True when the generated matches are exactly one per pair across the current
// sides. A side edit, a removal or a late entrant after the draw makes it false.
export function drawMatchesSides(
  entrants: { playerId: string; side: string | null }[],
  matches: { player_a_id: string | null; player_b_id: string | null }[],
): boolean {
  const sideOf = new Map(entrants.map((e) => [e.playerId, e.side]))
  const a = entrants.filter((e) => e.side === 'a').length
  const b = entrants.filter((e) => e.side === 'b').length
  if (a + b !== entrants.length || matches.length !== a * b) return false
  const pairs = new Set<string>()
  for (const m of matches) {
    if (sideOf.get(m.player_a_id ?? '') !== 'a' || sideOf.get(m.player_b_id ?? '') !== 'b') return false
    pairs.add(`${m.player_a_id}|${m.player_b_id}`)
  }
  return pairs.size === matches.length
}

export interface SideNames {
  side_a_name: string | null
  side_b_name: string | null
}

export function sideDisplayName(side: Side, names: SideNames): string {
  const name = side === 'a' ? names.side_a_name : names.side_b_name
  return name?.trim() || (side === 'a' ? 'Group A' : 'Group B')
}
