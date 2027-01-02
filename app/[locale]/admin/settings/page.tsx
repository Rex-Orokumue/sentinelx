import type { Metadata } from 'next'
import { requireAdmin } from '@/lib/admin/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { BACKUP_PAYER_KEY } from '@/lib/wallet/backup-payer'
import { BackupPayerForm } from '@/components/admin/BackupPayerForm'

export const metadata: Metadata = { title: 'Settings · Admin · SentinelX' }

export default async function AdminSettingsPage() {
  await requireAdmin()
  const admin = createAdminClient()
  const [{ data: roles }, { data: setting }] = await Promise.all([
    admin.from('user_roles').select('user_id').eq('role', 'admin'),
    admin.from('platform_settings').select('value').eq('key', BACKUP_PAYER_KEY).maybeSingle(),
  ])
  const ids = (roles ?? []).map((r) => r.user_id)
  const { data: profiles } = await admin.from('profiles').select('id, username, display_name').in('id', ids)
  const admins = (profiles ?? []).map((p) => ({ id: p.id, name: p.display_name ?? p.username ?? 'Admin' }))

  return (
    <section className="max-w-xl">
      <h2 className="mb-4 text-base font-bold text-white">Settings</h2>
      <BackupPayerForm admins={admins} current={typeof setting?.value === 'string' ? setting.value : ''} />
    </section>
  )
}
