import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fakeSupabase } from '@/lib/testing/fake-supabase'

const state = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => state.client }))
const { requireStaff } = vi.hoisted(() => ({ requireStaff: vi.fn() }))
vi.mock('@/lib/admin/auth', () => ({ requireStaff }))

import { setPromoStep } from './promo-actions'

const tables: Record<string, Record<string, unknown>[]> = {}
const form = (done: string) => { const fd = new FormData(); fd.set('tournamentId', 'c1'); fd.set('stepKey', 'reminder'); fd.set('done', done); return fd }

beforeEach(() => {
  vi.clearAllMocks(); vi.useFakeTimers(); vi.setSystemTime(new Date('2027-01-05T10:00:00Z'))
  requireStaff.mockResolvedValue({ userId: 'm1' })
  tables.tournament_promo_steps = [{ tournament_id: 'c1', step_key: 'reminder', done_at: null, done_by: null }]
  state.client = fakeSupabase(tables).client
})
afterEach(() => vi.useRealTimers())

describe('setPromoStep', () => {
  it('records who ticked it and when, and can untick it', async () => {
    await setPromoStep(form('true'))
    expect(tables.tournament_promo_steps[0]).toMatchObject({ done_at: '2027-01-05T10:00:00.000Z', done_by: 'm1' })
    await setPromoStep(form('false'))
    expect(tables.tournament_promo_steps[0]).toMatchObject({ done_at: null, done_by: null })
  })
  it('changes nothing for someone who is not staff', async () => {
    requireStaff.mockRejectedValue(new Error('redirect'))
    await expect(setPromoStep(form('true'))).rejects.toThrow('redirect')
    expect(tables.tournament_promo_steps[0].done_at).toBeNull()
  })
})
