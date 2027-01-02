import type { createClient } from '@/lib/supabase/server'
import { toDateTimeLocal } from '@/lib/format'
import { PLATFORM_TIMEZONE } from '@/lib/time/zone'
import { deriveSchedulingView, matchWindow, suggestSlots, type Proposal, type ProposalStatus } from './scheduling'
import type { AgreeTimeCardProps } from '@/components/match/AgreeTimeCard'

type Supabase = ReturnType<typeof createClient>

function slotLabel(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: PLATFORM_TIMEZONE,
  })
}

// Everything the Agree-a-time card needs, for one participant. `supabase` is the
// viewer's own client: the proposals policy limits the rows to their matches.
export async function getMatchScheduling(
  supabase: Supabase,
  args: {
    userId: string
    now: Date
    match: {
      id: string
      scheduledAt: string
      agreedAt: string | null
      roundGapDays: number
      playBy?: string | null
      playerAId: string | null
      playerBId: string | null
      captainAId: string | null
      captainBId: string | null
    }
  },
): Promise<{ card: Omit<AgreeTimeCardProps, 'matchId' | 'opponentName'> }> {
  const { userId, now, match } = args
  const { data } = await supabase
    .from('match_time_proposals')
    .select('id, set_id, proposer_side, slot_at, status, created_at')
    .eq('match_id', match.id)
    .order('slot_at')

  const proposals: Proposal[] = (data ?? []).map((r) => ({
    id: r.id,
    setId: r.set_id,
    side: r.proposer_side as 'a' | 'b',
    slotAt: r.slot_at,
    status: r.status as ProposalStatus,
    createdAt: r.created_at,
  }))

  // Solo: the two players. Squads: the captain acts, members only look on; a
  // member's side does not matter because they get no controls.
  const side: 'a' | 'b' | null =
    userId === match.playerAId || userId === match.captainAId
      ? 'a'
      : userId === match.playerBId || userId === match.captainBId
        ? 'b'
        : null

  const window = matchWindow({ scheduledAt: match.scheduledAt, roundGapDays: match.roundGapDays, playBy: match.playBy })
  const state = deriveSchedulingView({ proposals, side: side ?? 'a', agreedAt: match.agreedAt, now })

  return {
    card: {
      view: state.view,
      canAct: side !== null,
      limitReached: state.limitReached,
      agreedLabel: match.agreedAt ? slotLabel(match.agreedAt) : null,
      suggestions: suggestSlots(window, now).map((value) => ({ value, label: slotLabel(value) })),
      pending: state.pending.map((p) => ({ id: p.id, label: slotLabel(p.slotAt) })),
      customMin: toDateTimeLocal(window.start),
      // The window's end is exclusive.
      customMax: toDateTimeLocal(new Date(new Date(window.end).getTime() - 60_000).toISOString()),
    },
  }
}
