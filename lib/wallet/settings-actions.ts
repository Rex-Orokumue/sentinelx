'use server'
import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/admin/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { BACKUP_PAYER_KEY } from './backup-payer'

export type BackupPayerState = { error?: string; success?: boolean } | undefined

export async function setBackupPayer(_prev: BackupPayerState, formData: FormData): Promise<BackupPayerState> {
  const { userId } = await requireAdmin()
  const id = String(formData.get('backupAdminId') ?? '')
  const admin = createAdminClient()
  if (id) {
    const { data } = await admin.from('user_roles').select('user_id').eq('user_id', id).eq('role', 'admin').maybeSingle()
    if (!data) return { error: 'Choose an admin.' }
  }
  const { error } = await admin
    .from('platform_settings')
    .upsert({ key: BACKUP_PAYER_KEY, value: id, updated_by: userId, updated_at: new Date().toISOString() }, { onConflict: 'key' })
  if (error) return { error: 'Could not save. Please try again.' }
  revalidatePath('/admin/settings')
  return { success: true }
}
