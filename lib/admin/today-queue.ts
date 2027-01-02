// Reads what staff need to act on now. Callers must have run requireStaff() first.
import { createClient } from '@/lib/supabase/server'
import type { StaffRole } from './auth'
import { fetchExchangeItems, fetchResultItems, fetchWithdrawalItems } from './notification-queue'
import type { AdminNotificationItem } from './notification-copy'
import { cadenceGap } from './cadence'
import { buildItem, rankToday, visibleForRole, type TodayItem, type TodayKind } from './today'
import { payoutState } from './payout-timer'

export interface TodayQueue {
  items: TodayItem[]
  nextClosing: { title: string; registrationEnd: string } | null
}

const RESULT_KINDS: Partial<Record<AdminNotificationItem['type'], TodayKind>> = {
  result_disputed: 'result_disputed',
  result_needs_review: 'result_needs_review',
  result_no_submission: 'result_no_submission',
}

export async function getTodayQueue(role: StaffRole, now: Date = new Date()): Promise<TodayQueue> {
  const supabase = createClient()
  const [results, listings, withdrawals, { data: cupRows }] = await Promise.all([
    fetchResultItems(supabase),
    fetchExchangeItems(supabase),
    role === 'admin' ? fetchWithdrawalItems(supabase) : Promise.resolve([]),
    supabase
      .from('tournaments')
      .select('id, title, status, registration_start, registration_end, created_at, is_test')
      .eq('is_test', false),
  ])
  const cups = cupRows ?? []

  const fromNotification = (n: AdminNotificationItem, kind: TodayKind, dueAt: string | null = null) =>
    buildItem({ kind, title: n.title, subtitle: n.body, createdAt: n.createdAt, dueAt, href: n.link }, now)

  const items: TodayItem[] = [
    ...results.map((n) => fromNotification(n, RESULT_KINDS[n.type] ?? 'result_needs_review')),
    ...listings.map((n) => fromNotification(n, 'exchange_listing')),
    ...withdrawals.map((n) => fromNotification(n, 'withdrawal', payoutState(n.createdAt, now).dueAt)),
  ]

  const open = cups.filter((c) => c.status === 'registration_open' && c.registration_end)
  for (const c of open) {
    const end = c.registration_end as string
    if (Date.parse(end) >= now.getTime()) continue
    items.push(
      buildItem(
        { kind: 'close_registration', title: 'Close registration and draw', subtitle: c.title, createdAt: end, dueAt: end, href: `/admin/tournaments/${c.id}/bracket` },
        now,
      ),
    )
  }

  const cadence = cadenceGap(cups, now)
  if (cadence.gap) {
    items.push(
      buildItem(
        {
          kind: 'cadence_gap',
          title: 'No new cup announced',
          subtitle: cadence.daysSince === null ? 'No cup has been announced yet' : `Last one was ${cadence.daysSince} days ago`,
          createdAt: now.toISOString(),
          dueAt: null,
          severity: 'due_soon',
          href: '/admin/templates',
        },
        now,
      ),
    )
  }

  const next = open
    .filter((c) => Date.parse(c.registration_end as string) >= now.getTime())
    .sort((a, b) => Date.parse(a.registration_end as string) - Date.parse(b.registration_end as string))[0]

  return {
    items: rankToday(visibleForRole(items, role)),
    nextClosing: next ? { title: next.title, registrationEnd: next.registration_end as string } : null,
  }
}
