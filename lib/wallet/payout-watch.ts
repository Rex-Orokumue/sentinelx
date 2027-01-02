// Alerts admins (never moderators) about withdrawals running towards the 24h promise.
import type { createAdminClient } from '@/lib/supabase/admin'
import { notifyInApp } from '@/lib/notifications/inbox'
import { pushPrerendered } from '@/lib/notifications/push'
import { payoutState } from '@/lib/admin/payout-timer'
import { formatNaira } from '@/lib/format'
import { BACKUP_PAYER_KEY } from './backup-payer'

type Admin = ReturnType<typeof createAdminClient>

// A platform_settings row per alert sent: its primary key is the dedupe.
async function claim(admin: Admin, key: string, now: Date): Promise<boolean> {
  const { error } = await admin.from('platform_settings').insert({ key, value: now.toISOString() })
  if (error && error.code !== '23505') throw new Error(`payout-watch: ${error.message}`)
  return !error
}

export async function runPayoutWatch(admin: Admin, now: Date): Promise<{ alerted: number }> {
  const { data: pending, error } = await admin
    .from('withdrawal_requests')
    .select('id, amount, requested_at, profiles(username, display_name)')
    .eq('status', 'pending')
  if (error) throw new Error(`payout-watch: ${error.message}`)

  const due = (pending ?? []).filter((w) => payoutState(w.requested_at, now).state !== 'ok')
  if (due.length === 0) return { alerted: 0 }

  const [{ data: roles, error: roleError }, { data: setting, error: settingError }] = await Promise.all([
    admin.from('user_roles').select('user_id').eq('role', 'admin'),
    admin.from('platform_settings').select('value').eq('key', BACKUP_PAYER_KEY).maybeSingle(),
  ])
  // Throw before claiming anything: a claimed alert is never sent again.
  const readError = roleError ?? settingError
  if (readError) throw new Error(`payout-watch: ${readError.message}`)
  const admins = Array.from(new Set((roles ?? []).map((r) => r.user_id)))
  if (admins.length === 0) throw new Error('payout-watch: no admin to alert')

  let alerted = 0
  for (const w of due) {
    const escalate = payoutState(w.requested_at, now).state !== 'warn12'
    if (!(await claim(admin, `${escalate ? 'payout20' : 'payout12'}:${w.id}`, now))) continue
    alerted += 1
    const player = Array.isArray(w.profiles) ? w.profiles[0] : w.profiles
    const body = `${player?.display_name ?? player?.username ?? 'Player'} — ${formatNaira(w.amount)}`
    for (const id of admins) {
      const title = !escalate
        ? 'Payout waiting 12 hours'
        : id === setting?.value
          ? 'You are the backup payer: payout due'
          : 'Payout due within 4 hours or overdue'
      await notifyInApp({ playerId: id, type: 'withdrawal_pending', title, body, link: '/admin/wallet' })
      await pushPrerendered(id, 'withdrawal_pending', { title, body }, { url: '/admin/wallet' })
    }
  }
  return { alerted }
}
