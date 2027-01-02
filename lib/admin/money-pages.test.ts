import { describe, it, expect, vi } from 'vitest'

const { requireAdmin, createAdminClient } = vi.hoisted(() => ({
  requireAdmin: vi.fn().mockRejectedValue(new Error('redirect')),
  createAdminClient: vi.fn(),
}))
vi.mock('@/lib/admin/auth', () => ({ requireAdmin, requireStaff: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient }))

import FinancePage from '@/app/[locale]/admin/finance/page'
import CupFinancePage from '@/app/[locale]/admin/tournaments/[id]/finance/page'
import SettingsPage from '@/app/[locale]/admin/settings/page'

describe('money pages', () => {
  it.each([
    ['roll-up', () => FinancePage()],
    ['cup finance', () => CupFinancePage({ params: { id: 'c1' } })],
    ['settings', () => SettingsPage()],
  ])('%s refuses a non-admin before reading anything', async (_name, render) => {
    await expect(render()).rejects.toThrow('redirect')
    expect(createAdminClient).not.toHaveBeenCalled()
  })
})
