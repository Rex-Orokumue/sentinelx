// Group count from the registered (paid) player count. 0 => straight knockout.
export function groupCountFor(n: number): 0 | 2 | 4 | 8 {
  if (n <= 8) return 0
  if (n <= 16) return 2
  if (n <= 32) return 4
  return 8 // 33–64
}

// Every group count that keeps each group within the documented 2-8 players/group rule.
// n<=8 -> [0] (straight knockout only, no group-stage option).
export function validGroupCounts(n: number): number[] {
  if (n <= 8) return [0]
  const min = Math.ceil(n / 8)
  const max = Math.floor(n / 2)
  const out: number[] = []
  for (let g = min; g <= max; g++) out.push(g)
  return out
}

// An admin-submitted override wins if it's within the valid range for the seeded count;
// otherwise fall back to the documented default tier. Never trust `requested` unchecked.
export function resolveGroupCount(
  requested: number | null | undefined,
  seededCount: number,
): number {
  if (requested != null && validGroupCounts(seededCount).includes(requested)) return requested
  return groupCountFor(seededCount)
}

// Manual group-reassignment guards (admin bracket page, pre-publish only).
// Round-robin needs at least 2 players, so a move can never drop a group below
// that; the 8-player ceiling mirrors the max group size the auto-draw already
// enforces via validGroupCounts' `min` (ceil(n/8) groups).
export function canMoveOutOfGroup(currentGroupSize: number): boolean {
  return currentGroupSize > 2
}

export function canReceiveIntoGroup(currentGroupSize: number): boolean {
  return currentGroupSize < 8
}

// Snake draft: row 0 fills groups left→right, row 1 right→left, etc.
export function snakeDistribute(orderedPlayerIds: string[], groups: number): string[][] {
  const out: string[][] = Array.from({ length: groups }, () => [])
  orderedPlayerIds.forEach((id, i) => {
    const row = Math.floor(i / groups)
    const pos = i % groups
    const g = row % 2 === 0 ? pos : groups - 1 - pos
    out[g].push(id)
  })
  return out
}

// Every unordered pair once (all-play-all).
export function roundRobinPairs(playerIds: string[]): [string, string][] {
  const pairs: [string, string][] = []
  for (let i = 0; i < playerIds.length; i++) {
    for (let j = i + 1; j < playerIds.length; j++) pairs.push([playerIds[i], playerIds[j]])
  }
  return pairs
}

export function nextPow2(n: number): number {
  let p = 1
  while (p < n) p *= 2
  return p
}

export type KnockoutRoundName = 'final' | 'semi_final' | 'quarter_final' | 'round_of_16' | 'round_of_32'

// Single source of truth for "how many players are left" -> "what is this round
// called". Both the live draw and the projected (not-yet-generated) bracket
// shape read from here so the two can never disagree.
export function roundNameForBracketSize(size: number): KnockoutRoundName {
  if (size <= 2) return 'final'
  if (size <= 4) return 'semi_final'
  if (size <= 8) return 'quarter_final'
  if (size <= 16) return 'round_of_16'
  return 'round_of_32'
}

// First knockout round from seeded players. bracketSize = next power of 2 >= n;
// the top (bracketSize - n) seeds get byes; the rest pair highest-vs-lowest.
//
// The round name MUST reflect the bracket size, because advancement walks
// ROUND_ORDER forward from here and the tournament is treated as decided when
// it reaches 'final'. Naming a 16-player bracket 'quarter_final' would land 4
// survivors in a round called 'final' — two "final" matches, and confirmResult
// pays the full prize pool on each one.
export function knockoutRound1(orderedPlayerIds: string[]): {
  round: KnockoutRoundName
  matches: [string, string][]
  byePlayerIds: string[]
} {
  const n = orderedPlayerIds.length
  const size = nextPow2(n)
  const byes = size - n
  const byePlayerIds = orderedPlayerIds.slice(0, byes)
  const playing = orderedPlayerIds.slice(byes)
  const matches: [string, string][] = []
  for (let i = 0, j = playing.length - 1; i < j; i++, j--) matches.push([playing[i], playing[j]])
  return { round: roundNameForBracketSize(size), matches, byePlayerIds }
}

// Every player on side A meets every player on side B once, and nobody plays
// twice on one matchday (0-based). With unequal sides there are as many
// matchdays as the longer side, and its extra players take turns resting.
export function crossGroupPairs(sideA: string[], sideB: string[]): { matchday: number; a: string; b: string }[] {
  if (sideA.length === 0 || sideB.length === 0) throw new Error('A cross-side draw needs players on both sides.')
  const size = Math.max(sideA.length, sideB.length)
  const pairs: { matchday: number; a: string; b: string }[] = []
  for (let matchday = 0; matchday < size; matchday++) {
    for (let i = 0; i < sideA.length; i++) {
      const j = (i + matchday) % size
      if (j < sideB.length) pairs.push({ matchday, a: sideA[i], b: sideB[j] })
    }
  }
  return pairs
}
