// Reads what staff need to act on now. Callers must have run requireStaff() first.
import { createClient } from '@/lib/supabase/server'
import type { StaffRole } from './auth'
import { fetchExchangeItems, fetchResultItems, fetchWithdrawalItems } from './notification-queue'
import type { AdminNotificationItem } from './notification-copy'
import { cadenceGap } from './cadence'
import { buildItem, rankToday, visibleForRole, type TodayItem, type TodayKind } from './today'
import { payoutState } from './payout-timer'
import { isUnderfilled } from './today'
import { promoStepLabel } from '@/lib/tournaments/promo-schedule'

// Steps that only make sense while players can still sign up.
const SIGNUP_STEPS = ['announce_community', 'poster_status', 'partner_groups', 'reminder', 'last_call']
// A finished cup's last steps stop nagging after this long.
const FINISHED_STEP_MS = 7 * 86_400_000

export interface TodayQueue {
  items: TodayItem[]
  nextClosing: { title: string; registrationEnd: string } | null
}

const RESULT_KINDS: Partial<Record<AdminNotificationItem['type'], TodayKind>> = {
  result_disputed: 'result_disputed',
  result_needs_review: 'result_needs_review',
  result_no_submission: 'result_no_submission',
}

// A failed read must not look like "nothing to do".
function rows<T>(result: { data: T[] | null; error: { message: string } | null }): T[] {
  if (result.error) throw new Error(`today: ${result.error.message}`)
  return result.data ?? []
}

export async function getTodayQueue(role: StaffRole, now: Date = new Date()): Promise<TodayQueue> {
  const supabase = createClient()
  const [results, listings, withdrawals, cupResult] = await Promise.all([
    fetchResultItems(supabase, true),
    fetchExchangeItems(supabase, true),
    role === 'admin' ? fetchWithdrawalItems(supabase, true) : Promise.resolve([]),
    supabase
      .from('tournaments')
      .select('id, title, status, max_players, registration_start, registration_end, created_at, is_test')
      .eq('is_test', false),
  ])
  const cups = rows(cupResult)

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

  const [stepResult, entryResult] = await Promise.all([
    supabase.from('tournament_promo_steps').select('tournament_id, step_key, due_at').is('done_at', null).lt('due_at', now.toISOString()),
    open.length
      ? supabase.from('tournament_registrations').select('tournament_id').in('tournament_id', open.map((c) => c.id)).eq('payment_status', 'paid')
      : Promise.resolve({ data: [] as { tournament_id: string }[], error: null }),
  ])
  const steps = rows(stepResult)
  const entries = rows(entryResult)

  const cupById = new Map(cups.map((c) => [c.id, c]))
  for (const s of steps) {
    const cup = cupById.get(s.tournament_id)
    if (!cup || cup.status === 'draft' || cup.status === 'cancelled') continue
    if (cup.status !== 'registration_open' && SIGNUP_STEPS.includes(s.step_key)) continue
    if (cup.status === 'completed' && now.getTime() - Date.parse(s.due_at) > FINISHED_STEP_MS) continue
    items.push(
      buildItem(
        {
          kind: 'promo_step',
          title: promoStepLabel(s.step_key),
          subtitle: cup.title,
          createdAt: s.due_at,
          dueAt: s.due_at,
          href: `/admin/tournaments/${cup.id}/promote`,
          action: { type: 'mark_promo_step', tournamentId: cup.id, stepKey: s.step_key },
        },
        now,
      ),
    )
  }

  for (const c of open) {
    const entrants = entries.filter((e) => e.tournament_id === c.id).length
    if (!isUnderfilled({ ...c, entrants }, now)) continue
    items.push(
      buildItem(
        {
          kind: 'underfilled_cup',
          title: 'Cup is under half full',
          subtitle: `${c.title} — ${entrants} of ${c.max_players} places`,
          createdAt: now.toISOString(),
          dueAt: c.registration_end,
          severity: 'due_soon',
          href: `/admin/tournaments/${c.id}/promote`,
        },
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
