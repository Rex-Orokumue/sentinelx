import type { createAdminClient } from '@/lib/supabase/admin'
import { PLATFORM_TIMEZONE } from '@/lib/time/zone'
import { MIN_NOTICE_HOURS, confirmationSchedule } from './confirm-timeline'

type Admin = ReturnType<typeof createAdminClient>

/** When an unanswered entry is released: T-24h, and never under 12 hours' notice. */
export function answerBy(startAt: string, requestedAt: string): string {
  const release = new Date(confirmationSchedule(startAt).releaseAt).getTime()
  const notice = new Date(requestedAt).getTime() + MIN_NOTICE_HOURS * 3_600_000
  return new Date(Math.max(release, notice)).toISOString()
}

export function formatAnswerBy(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: PLATFORM_TIMEZONE,
  })
}

export type PendingConfirmation = { registrationId: string; title: string; slug: string; answerBy: string }

// The caller's own entries that are waiting for "I'm in".
export async function loadPendingConfirmations(
  admin: Admin,
  userId: string,
  tournamentId?: string,
): Promise<PendingConfirmation[]> {
  let query = admin
    .from('tournament_registrations')
    .select('id, confirm_requested_at, tournament:tournaments!inner(title, slug, status, tournament_start)')
    .eq('player_id', userId)
    .eq('status', 'active')
    .eq('payment_status', 'paid')
    .is('confirmed_at', null)
    .not('confirm_requested_at', 'is', null)
  if (tournamentId) query = query.eq('tournament_id', tournamentId)
  const { data } = await query

  const rows = (data ?? []) as unknown as {
    id: string
    confirm_requested_at: string
    tournament: { title: string; slug: string; status: string; tournament_start: string | null } | null
  }[]
  return rows.flatMap((r) => {
    const t = r.tournament
    const open = t && (t.status === 'registration_open' || t.status === 'registration_closed')
    if (!open || !t.tournament_start || new Date(t.tournament_start).getTime() <= Date.now()) return []
    return [{ registrationId: r.id, title: t.title, slug: t.slug, answerBy: answerBy(t.tournament_start, r.confirm_requested_at) }]
  })
}
