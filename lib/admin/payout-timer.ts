// The public promise: bank withdrawals are paid within this many hours of the request.
export const PAYOUT_PROMISE_HOURS = 24
export const PAYOUT_WARN_HOURS = 12
export const PAYOUT_ESCALATE_HOURS = 20

const HOUR = 3_600_000

export type PayoutLevel = 'ok' | 'warn12' | 'warn20' | 'overdue'

export function payoutState(requestedAt: string, now: Date) {
  const requested = Date.parse(requestedAt)
  const due = requested + PAYOUT_PROMISE_HOURS * HOUR
  const age = (now.getTime() - requested) / HOUR
  const remainingMs = due - now.getTime()
  const state: PayoutLevel =
    remainingMs < 0 ? 'overdue' : age >= PAYOUT_ESCALATE_HOURS ? 'warn20' : age >= PAYOUT_WARN_HOURS ? 'warn12' : 'ok'
  return { dueAt: new Date(due).toISOString(), remainingMs, state }
}

export function isLate(requestedAt: string, resolvedAt: string): boolean {
  return Date.parse(resolvedAt) - Date.parse(requestedAt) > PAYOUT_PROMISE_HOURS * HOUR
}

export function formatRemaining(remainingMs: number): string {
  const minutes = Math.floor(Math.abs(remainingMs) / 60_000)
  const hours = Math.floor(minutes / 60)
  const span = hours >= 48 ? `${Math.floor(hours / 24)}d ${hours % 24}h` : hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`
  return remainingMs < 0 ? `${span} overdue` : `${span} left`
}
