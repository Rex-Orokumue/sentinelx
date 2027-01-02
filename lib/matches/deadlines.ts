// Pure rules for a fixture's play-by deadline and for reporting an absent opponent.
import { addRoundGapDays } from '@/lib/tournaments/round-schedule'
import { fromDateLocal } from '@/lib/format'
import { PLATFORM_TIMEZONE } from '@/lib/time/zone'
import { CHECK_IN_CLOSES_AFTER_MIN } from './check-in'

export const REPORT_BEFORE_DEADLINE_HOURS = 24

export function computePlayBy(scheduledAt: string | null, roundGapDays: number): string | null {
  return scheduledAt ? addRoundGapDays(scheduledAt, roundGapDays) : null
}

type Deadlined = { playBy: string | null; scheduledAt: string | null; agreedAt?: string | null }

// play_by when the fixture has one; otherwise the old rule, the end of the WAT
// match day, so fixtures made before deadlines existed behave as they did.
// An agreed kick-off later than that holds the deadline until its check-in has
// closed, so nobody is proposed as a no-show before the time they agreed.
export function effectiveDeadline({ playBy, scheduledAt, agreedAt }: Deadlined): string | null {
  const base = baseDeadline(playBy, scheduledAt)
  if (!base || !agreedAt) return base
  const agreedEnd = new Date(agreedAt).getTime() + CHECK_IN_CLOSES_AFTER_MIN * 60_000
  return agreedEnd > new Date(base).getTime() ? new Date(agreedEnd).toISOString() : base
}

function baseDeadline(playBy: string | null, scheduledAt: string | null): string | null {
  if (playBy) return new Date(playBy).toISOString()
  if (!scheduledAt) return null
  const day = new Date(scheduledAt).toLocaleDateString('sv-SE', { timeZone: PLATFORM_TIMEZONE })
  const start = fromDateLocal(day)
  return start ? addRoundGapDays(start, 1) : null
}

export function deadlinePassed(match: Deadlined, now: Date): boolean {
  const deadline = effectiveDeadline(match)
  return !!deadline && now.getTime() >= new Date(deadline).getTime()
}

export function canReportNoShow(args: {
  reporterCheckedIn: boolean
  opponentCheckedIn: boolean
  agreedAt: string | null
  deadline: string | null
  now: Date
}): boolean {
  if (!args.reporterCheckedIn || args.opponentCheckedIn) return false
  const now = args.now.getTime()
  if (args.agreedAt) return now > new Date(args.agreedAt).getTime() + CHECK_IN_CLOSES_AFTER_MIN * 60_000
  return !!args.deadline && now > new Date(args.deadline).getTime() - REPORT_BEFORE_DEADLINE_HOURS * 3_600_000
}
