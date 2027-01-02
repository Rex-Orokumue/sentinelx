// Pure ranking rules for the staff Today queue. The data is read in today-queue.ts.
import type { StaffRole } from './auth'

export type TodayKind =
  | 'result_disputed'
  | 'result_needs_review'
  | 'result_no_submission'
  | 'withdrawal'
  | 'close_registration'
  | 'promo_step'
  | 'underfilled_cup'
  | 'cadence_gap'
  | 'exchange_listing'

export type Severity = 'overdue' | 'due_soon' | 'normal'

export interface TodayAction {
  type: 'mark_promo_step'
  tournamentId: string
  stepKey: string
}

export interface TodayItem {
  kind: TodayKind
  title: string
  subtitle: string
  createdAt: string
  ageLabel: string
  dueAt: string | null
  severity: Severity
  href: string
  action?: TodayAction
}

const DUE_SOON_MS = 6 * 3_600_000
const MONEY_KINDS: readonly TodayKind[] = ['withdrawal']
const SEVERITY_RANK: Record<Severity, number> = { overdue: 0, due_soon: 1, normal: 2 }

export function severityOf(dueAt: string | null, now: Date): Severity {
  if (!dueAt) return 'normal'
  const left = Date.parse(dueAt) - now.getTime()
  return left < 0 ? 'overdue' : left <= DUE_SOON_MS ? 'due_soon' : 'normal'
}

export function ageLabel(createdAt: string, now: Date): string {
  const minutes = Math.max(0, Math.round((now.getTime() - Date.parse(createdAt)) / 60_000))
  if (minutes < 60) return `${minutes}m`
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h`
  return `${Math.floor(minutes / (24 * 60))}d`
}

// `severity` is passed only by items that need attention now but have missed no deadline.
export function buildItem(
  input: Omit<TodayItem, 'ageLabel' | 'severity'> & { severity?: Severity },
  now: Date,
): TodayItem {
  return { ...input, ageLabel: ageLabel(input.createdAt, now), severity: input.severity ?? severityOf(input.dueAt, now) }
}

const time = (iso: string | null) => (iso ? Date.parse(iso) : Number.MAX_SAFE_INTEGER)

export function rankToday(items: TodayItem[]): TodayItem[] {
  return [...items].sort(
    (a, b) =>
      SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
      (a.severity === 'normal'
        ? Number(b.kind === 'result_disputed') - Number(a.kind === 'result_disputed')
        : time(a.dueAt) - time(b.dueAt)) ||
      time(a.createdAt) - time(b.createdAt),
  )
}

export function visibleForRole(items: TodayItem[], role: StaffRole): TodayItem[] {
  return role === 'admin' ? items : items.filter((i) => !MONEY_KINDS.includes(i.kind))
}

const UNDERFILL_SHARE = 0.5
const UNDERFILL_WINDOW_MS = 3 * 86_400_000

export function isUnderfilled(
  cup: { status: string; max_players: number | null; registration_end: string | null; entrants: number },
  now: Date,
): boolean {
  if (cup.status !== 'registration_open' || !cup.max_players || !cup.registration_end) return false
  const left = Date.parse(cup.registration_end) - now.getTime()
  return left > 0 && left < UNDERFILL_WINDOW_MS && cup.entrants < cup.max_players * UNDERFILL_SHARE
}
