// Pure timing for "confirm you're in". T is the cup's tournament_start.
export const ASK_HOURS_BEFORE = 72
export const REMIND_HOURS_BEFORE = 36
export const RELEASE_HOURS_BEFORE = 24
// Nobody loses a spot without at least this long to answer.
export const MIN_NOTICE_HOURS = 12

const HOUR = 3_600_000
const before = (start: string, hours: number) => new Date(new Date(start).getTime() - hours * HOUR).toISOString()

export function confirmationSchedule(startAt: string): { askAt: string; remindAt: string; releaseAt: string } {
  return {
    askAt: before(startAt, ASK_HOURS_BEFORE),
    remindAt: before(startAt, REMIND_HOURS_BEFORE),
    releaseAt: before(startAt, RELEASE_HOURS_BEFORE),
  }
}

export type ConfirmationStep = 'ask' | 'remind' | 'release' | null

export function confirmationStep(args: {
  startAt: string
  requestedAt: string | null
  confirmedAt: string | null
  now: Date
}): ConfirmationStep {
  const now = args.now.getTime()
  if (args.confirmedAt || now >= new Date(args.startAt).getTime()) return null
  const plan = confirmationSchedule(args.startAt)
  if (now < new Date(plan.askAt).getTime()) return null
  if (!args.requestedAt) return 'ask'
  const hadNotice = now - new Date(args.requestedAt).getTime() >= MIN_NOTICE_HOURS * HOUR
  if (hadNotice && now >= new Date(plan.releaseAt).getTime()) return 'release'
  return now >= new Date(plan.remindAt).getTime() ? 'remind' : null
}
