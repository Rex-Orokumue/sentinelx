import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fakeSupabase } from '@/lib/testing/fake-supabase'

const state = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => state.client }))
const { requireAdmin } = vi.hoisted(() => ({ requireAdmin: vi.fn() }))
vi.mock('@/lib/admin/auth', () => ({ requireAdmin }))

import { setBackupPayer } from './settings-actions'

const tables = { user_roles: [{ user_id: 'a1', role: 'admin' }, { user_id: 'm1', role: 'moderator' }], platform_settings: [] as Record<string, unknown>[] }
const form = (id: string) => { const fd = new FormData(); fd.set('backupAdminId', id); return fd }

beforeEach(() => {
  vi.clearAllMocks()
  requireAdmin.mockResolvedValue({ userId: 'a1' })
  tables.platform_settings = []
  state.client = fakeSupabase(tables).client
})

describe('setBackupPayer', () => {
  it('saves an admin as the backup payer, replacing the previous one', async () => {
    expect(await setBackupPayer(undefined, form('a1'))).toEqual({ success: true })
    expect(await setBackupPayer(undefined, form('a1'))).toEqual({ success: true })
    expect(tables.platform_settings).toEqual([expect.objectContaining({ key: 'payout_backup_admin_id', value: 'a1', updated_by: 'a1' })])
  })
  it('refuses someone who is not an admin', async () => {
    expect(await setBackupPayer(undefined, form('m1'))).toEqual({ error: 'Choose an admin.' })
    expect(tables.platform_settings).toEqual([])
  })
  it('clears it', async () => {
    await setBackupPayer(undefined, form('a1'))
    await setBackupPayer(undefined, form(''))
    expect(tables.platform_settings[0].value).toBe('')
  })
  it('writes nothing when the caller is not an admin', async () => {
    requireAdmin.mockRejectedValue(new Error('redirect'))
    await expect(setBackupPayer(undefined, form('a1'))).rejects.toThrow('redirect')
    expect(tables.platform_settings).toEqual([])
  })
})
