// States a match's check-in can be in, from the admin's point of view when
// deciding a no-show.
export type CheckInVerdict = 'both' | 'one' | 'none'

export interface CheckInState {
  playerACheckedIn: boolean
  playerBCheckedIn: boolean
}

// With an agreed kick-off, check-in is only evidence of turning up if it happens
// near that time. Both bounds are inclusive.
export const CHECK_IN_OPENS_BEFORE_MIN = 15
export const CHECK_IN_CLOSES_AFTER_MIN = 30

export function checkInWindow(agreedAt: string): { opensAt: string; closesAt: string } {
  const t = new Date(agreedAt).getTime()
  return {
    opensAt: new Date(t - CHECK_IN_OPENS_BEFORE_MIN * 60_000).toISOString(),
    closesAt: new Date(t + CHECK_IN_CLOSES_AFTER_MIN * 60_000).toISOString(),
  }
}

export function checkInTiming(agreedAt: string, now: Date): 'too_early' | 'open' | 'closed' {
  const { opensAt, closesAt } = checkInWindow(agreedAt)
  if (now.getTime() < new Date(opensAt).getTime()) return 'too_early'
  return now.getTime() > new Date(closesAt).getTime() ? 'closed' : 'open'
}

// The agreed time the window rule applies to: null while the cup has the rule
// switched off (tournaments.use_agreed_time), so a cup can wait for the mobile
// app to learn the new errors.
export function effectiveAgreedAt(match: {
  agreed_at?: string | null
  tournament?: { use_agreed_time: boolean } | { use_agreed_time: boolean }[] | null
}): string | null {
  const t = Array.isArray(match.tournament) ? match.tournament[0] ?? null : match.tournament ?? null
  return t?.use_agreed_time ? match.agreed_at ?? null : null
}

// Checking in is only meaningful once the match day has arrived and while the
// match is still open — there is nothing to be present for before that, and
// nothing to prove once a result is in. An agreed time, when there is one,
// replaces the match-day rule: a kick-off just after midnight opens the
// evening before.
export function canCheckIn(args: {
  isParticipant: boolean
  dayReached: boolean
  status: string
  alreadyCheckedIn: boolean
  agreedAt?: string | null
  now?: Date
}): boolean {
  if (!args.isParticipant) return false
  if (args.alreadyCheckedIn) return false
  if (args.agreedAt) {
    if (checkInTiming(args.agreedAt, args.now ?? new Date()) !== 'open') return false
  } else if (!args.dayReached) {
    return false
  }
  return args.status === 'scheduled' || args.status === 'live'
}

// What the check-ins say about who turned up. Deliberately just a reading of
// the evidence — it never decides the match. 'one' is the case the whole
// feature exists for: someone showed up and their opponent didn't.
export function checkInVerdict(state: CheckInState): CheckInVerdict {
  if (state.playerACheckedIn && state.playerBCheckedIn) return 'both'
  if (state.playerACheckedIn || state.playerBCheckedIn) return 'one'
  return 'none'
}

// The player who checked in when their opponent didn't — the one an admin
// would normally award a walkover to. Null unless exactly one checked in.
export function soleAttendee(
  state: CheckInState,
  playerAId: string | null,
  playerBId: string | null,
): string | null {
  if (checkInVerdict(state) !== 'one') return null
  return state.playerACheckedIn ? playerAId : playerBId
}

// Admin-facing sentence for the 'both'/'none' verdicts. Squad sides (non-null)
// get squad wording plus per-roster counts, since one present teammate is enough
// for a side to count as checked in but isn't the whole squad.
type SummarySide = { name: string; roster: { checkedIn: boolean }[] }
export function checkInSummary(verdict: 'both' | 'none', sideA: SummarySide | null, sideB: SummarySide | null): string {
  if (!sideA || !sideB) return verdict === 'both' ? 'Both players checked in.' : 'Neither player checked in.'
  if (verdict === 'none') return 'Neither squad checked in.'
  const count = (s: SummarySide) => `${s.name} ${s.roster.filter((r) => r.checkedIn).length} of ${s.roster.length}`
  return `Both squads have players checked in — ${count(sideA)}, ${count(sideB)}.`
}
