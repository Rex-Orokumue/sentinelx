import type { createAdminClient } from '@/lib/supabase/admin'
import { notifyBoth } from '@/lib/notifications/send'
import { claimNotification } from '@/lib/notifications/claim'
import { SITE_URL } from '@/lib/seo/site'
import { fieldIsSet } from './capacity'
import { ASK_HOURS_BEFORE, confirmationStep } from './confirm-timeline'
import { answerBy, formatAnswerBy } from './confirm-view'

type Admin = ReturnType<typeof createAdminClient>

// Asks, reminds, then releases the entrants of cups that need confirmation.
// Safe to run again: each step is recorded, and the release is one SQL
// transaction that refunds at most once.
export async function runConfirmToPlay(admin: Admin, now: Date) {
  const counts = { asked: 0, reminded: 0, released: 0, needsAdmin: 0 }
  const failures: string[] = []
  const { data: cups } = await admin
    .from('tournaments')
    .select('id, title, slug, tournament_start')
    .eq('requires_confirmation', true)
    .eq('entry_unit', 'solo')
    // Invitation cups are paid through the invitation flow, which a release cannot undo safely.
    .eq('invitation_only', false)
    .in('status', ['registration_open', 'registration_closed'])
    .gt('tournament_start', now.toISOString())
    .lte('tournament_start', new Date(now.getTime() + ASK_HOURS_BEFORE * 3_600_000).toISOString())

  for (const cup of cups ?? []) {
    // A release would be refused, so do not ask anyone to confirm or lose the spot.
    if (await fieldIsSet(admin, cup.id)) continue
    const startAt = cup.tournament_start as string
    const link = { link: `${SITE_URL}/tournaments/${cup.slug}` }
    const { data: entries } = await admin
      .from('tournament_registrations')
      .select('id, player_id, confirm_requested_at, confirmed_at')
      .eq('tournament_id', cup.id)
      .eq('status', 'active')
      .eq('payment_status', 'paid')
      .is('confirmed_at', null)

    for (const e of entries ?? []) {
      const step = confirmationStep({
        startAt,
        requestedAt: e.confirm_requested_at,
        confirmedAt: e.confirmed_at,
        now,
      })
      const ask = (requestedAt: string) => ({
        type: 'confirm_to_play' as const,
        tournament: cup.title,
        when: formatAnswerBy(answerBy(startAt, requestedAt)),
      })
      if (step === 'ask') {
        const { data: marked } = await admin
          .from('tournament_registrations')
          .update({ confirm_requested_at: now.toISOString() })
          .eq('id', e.id)
          .is('confirm_requested_at', null)
          .select('id')
        if (!marked?.length) continue
        void notifyBoth(e.player_id, ask(now.toISOString()), 'confirm_to_play', link)
        counts.asked += 1
      } else if (step === 'remind') {
        const key = `confirm_remind:${e.id}`
        if (!(await claimNotification(admin, { playerId: e.player_id, type: 'fixture_reminder', key }))) continue
        void notifyBoth(e.player_id, ask(e.confirm_requested_at as string), 'confirm_to_play', link)
        counts.reminded += 1
      } else if (step === 'release') {
        const { data, error } = await admin.rpc('release_unconfirmed_registration', { p_reg: e.id })
        if (error) {
          // One bad entry must not stop the rest; the run still reports failure at the end.
          failures.push(`${e.id}: ${error.message}`)
          continue
        }
        const status = (data as { status: string }).status
        if (status === 'needs_admin') counts.needsAdmin += 1
        if (status !== 'released') continue
        void notifyBoth(e.player_id, { type: 'spot_released', tournament: cup.title }, 'spot_released', link)
        counts.released += 1
      }
    }
  }
  if (failures.length) throw new Error(`release failed for ${failures.length} entries: ${failures.join('; ')}`)
  return counts
}
