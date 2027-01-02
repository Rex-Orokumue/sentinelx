// Pure rules for agreeing a kick-off time. The database functions
// (propose_match_times and friends) enforce the same limits atomically; these
// drive the UI and give the server actions a cheap first rejection. Keep the two
// in step.
import { fromDateTimeLocal, toDateTimeLocal } from '@/lib/format'
import { addRoundGapDays } from '@/lib/tournaments/round-schedule'
import { checkInTiming } from './check-in'

export const MIN_NOTICE_MIN = 30
export const MAX_SLOTS_PER_SET = 3
export const MAX_SETS_PER_SIDE = 3
export const PROPOSAL_TTL_HOURS = 24
// WAT wall-clock times offered as one-tap chips.
export const SUGGESTED_TIMES = ['18:00', '20:00', '21:30'] as const

export interface MatchWindow {
  start: string
  end: string
}

// The span a kick-off may fall in: from the match day to the end of the round gap.
// `end` is exclusive.
export function matchWindow(args: { scheduledAt: string; roundGapDays: number; playBy?: string | null }): MatchWindow {
  return {
    start: new Date(args.scheduledAt).toISOString(),
    end: args.playBy ? new Date(args.playBy).toISOString() : addRoundGapDays(args.scheduledAt, args.roundGapDays),
  }
}

export type SlotError =
  | 'no_slots'
  | 'too_many_slots'
  | 'invalid_slot'
  | 'duplicate_slot'
  | 'slot_too_soon'
  | 'slot_outside_window'

function slotError(slot: number, window: MatchWindow, now: Date): SlotError | null {
  if (slot < now.getTime() + MIN_NOTICE_MIN * 60_000) return 'slot_too_soon'
  if (slot < new Date(window.start).getTime() || slot >= new Date(window.end).getTime()) return 'slot_outside_window'
  return null
}

export function validateSlots(
  slots: string[],
  window: MatchWindow,
  now: Date,
): { ok: true; slots: string[] } | { ok: false; error: SlotError } {
  if (slots.length === 0) return { ok: false, error: 'no_slots' }
  if (slots.length > MAX_SLOTS_PER_SET) return { ok: false, error: 'too_many_slots' }
  const times = slots.map((s) => new Date(s).getTime())
  if (times.some(Number.isNaN)) return { ok: false, error: 'invalid_slot' }
  if (new Set(times).size !== times.length) return { ok: false, error: 'duplicate_slot' }
  for (const t of times) {
    const error = slotError(t, window, now)
    if (error) return { ok: false, error }
  }
  return { ok: true, slots: times.map((t) => new Date(t).toISOString()) }
}

export function suggestSlots(window: MatchWindow, now: Date): string[] {
  const out: string[] = []
  const end = new Date(window.end).getTime()
  // Start on whichever is later, the window's first day or today.
  let day = new Date(Math.max(new Date(window.start).getTime(), now.getTime())).toISOString()
  while (new Date(toDateTimeLocal(day).slice(0, 10) + 'T00:00:00+01:00').getTime() < end) {
    const date = toDateTimeLocal(day).slice(0, 10)
    for (const time of SUGGESTED_TIMES) {
      const slot = fromDateTimeLocal(`${date}T${time}`)
      if (slot && !slotError(new Date(slot).getTime(), window, now)) out.push(slot)
      if (out.length === MAX_SLOTS_PER_SET) return out
    }
    day = addRoundGapDays(day, 1)
  }
  return out
}

export type ProposalStatus = 'pending' | 'accepted' | 'declined' | 'withdrawn' | 'superseded' | 'expired'

export interface Proposal {
  id: string
  setId: string
  side: 'a' | 'b'
  slotAt: string
  status: ProposalStatus
  createdAt: string
}

export type ProposalAction =
  | { type: 'propose'; added: Proposal[] }
  | { type: 'accept'; proposalId: string }
  | { type: 'decline' }
  | { type: 'withdraw' }

function closePending(list: Proposal[], status: ProposalStatus): Proposal[] {
  return list.map((p) => (p.status === 'pending' ? { ...p, status } : p))
}

export function nextState(list: Proposal[], action: ProposalAction): Proposal[] {
  switch (action.type) {
    case 'propose':
      return [...closePending(list, 'superseded'), ...action.added]
    case 'accept': {
      if (!list.some((p) => p.id === action.proposalId && p.status === 'pending')) return list
      return closePending(
        list.map((p) => (p.id === action.proposalId ? { ...p, status: 'accepted' as const } : p)),
        'superseded',
      )
    }
    case 'decline':
      return closePending(list, 'declined')
    case 'withdraw':
      return closePending(list, 'withdrawn')
  }
}

// A pending set dies when its earliest slot passes or a day goes by unanswered.
// Applied on read, so no cron has to do it.
export function expireStale(list: Proposal[], now: Date): Proposal[] {
  const dead = new Set<string>()
  for (const p of list) {
    if (p.status !== 'pending') continue
    const ttlOver = now.getTime() >= new Date(p.createdAt).getTime() + PROPOSAL_TTL_HOURS * 3_600_000
    if (ttlOver || now.getTime() >= new Date(p.slotAt).getTime()) dead.add(p.setId)
  }
  return list.map((p) => (p.status === 'pending' && dead.has(p.setId) ? { ...p, status: 'expired' as const } : p))
}

export function canProposeMore(list: Proposal[], side: 'a' | 'b'): boolean {
  return new Set(list.filter((p) => p.side === side).map((p) => p.setId)).size < MAX_SETS_PER_SIDE
}

// Whether the opponent's WhatsApp number may be shown on a shared fixture.
// `hideForMinors` is a placeholder for the under-16 rule, which is an open legal
// question; it is always false today.
export function canShowOpponentNumber(args: { blockedEitherWay: boolean; hideForMinors: boolean }): boolean {
  return !args.blockedEitherWay && !args.hideForMinors
}

// What the Agree-a-time card should show this viewer.
export type SchedulingView = 'none' | 'waiting' | 'received' | 'agreed' | 'locked'

export function deriveSchedulingView(args: {
  proposals: Proposal[]
  side: 'a' | 'b'
  agreedAt: string | null
  now: Date
}): { view: SchedulingView; pending: Proposal[]; limitReached: boolean } {
  const live = expireStale(args.proposals, args.now)
  const pending = live.filter((p) => p.status === 'pending')
  const limitReached = !canProposeMore(live, args.side)
  const result = (view: SchedulingView) => ({ view, pending, limitReached })

  // Once check-in has opened the agreed time cannot move.
  if (args.agreedAt && checkInTiming(args.agreedAt, args.now) !== 'too_early') return result('locked')
  if (pending.length > 0) return result(pending[0].side === args.side ? 'waiting' : 'received')
  return result(args.agreedAt ? 'agreed' : 'none')
}

export type MatchStep = 'agree' | 'checkIn' | 'play' | 'submit'

// The step the Match Room highlights for a participant.
export function currentMatchStep(args: {
  agreedAt: string | null
  checkedIn: boolean
  submitted: boolean
  now: Date
}): MatchStep {
  if (args.submitted) return 'submit'
  if (!args.checkedIn) return args.agreedAt ? 'checkIn' : 'agree'
  if (args.agreedAt && checkInTiming(args.agreedAt, args.now) === 'closed') return 'submit'
  return 'play'
}
