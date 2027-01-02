import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fakeSupabase } from '@/lib/testing/fake-supabase'

const state = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => state.client }))
vi.mock('@/lib/supabase/server', () => ({ createClient: () => state.client }))
vi.mock('@/lib/admin/auth', () => ({ requireAdmin: vi.fn().mockResolvedValue({ userId: 'admin-1' }) }))
vi.mock('@/lib/notifications/inbox', () => ({ notifyInApp: vi.fn() }))
vi.mock('@/lib/notifications/send', () => ({ notifyBoth: vi.fn() }))
vi.mock('./service', () => ({ creditWallet: vi.fn() }))
const { applyMakeGood } = vi.hoisted(() => ({ applyMakeGood: vi.fn().mockResolvedValue(undefined) }))
vi.mock('./make-good', () => ({ applyMakeGood }))

import { resolveWalletWithdrawal } from './admin-actions'

const form = (action: string) => {
  const fd = new FormData()
  fd.set('id', 'w1')
  fd.set('action', action)
  fd.set('note', 'because')
  return fd
}
function setup() {
  state.client = fakeSupabase({
    withdrawal_requests: [{ id: 'w1', status: 'pending', player_id: 'p1', amount: 5000, requested_at: '2027-01-01T00:00:00Z' }],
  }).client
}

beforeEach(() => { vi.clearAllMocks(); vi.useFakeTimers(); vi.setSystemTime(new Date('2027-01-03T00:00:00Z')); setup() })
afterEach(() => vi.useRealTimers())

describe('resolveWalletWithdrawal and the make-good', () => {
  it('runs the make-good after marking a request paid', async () => {
    expect(await resolveWalletWithdrawal(undefined, form('paid'))).toEqual({ success: true })
    expect(applyMakeGood).toHaveBeenCalledWith(state.client, {
      withdrawalId: 'w1', playerId: 'p1', requestedAt: '2027-01-01T00:00:00Z', resolvedAt: '2027-01-03T00:00:00.000Z',
    })
  })
  it('does not run it for a rejection', async () => {
    await resolveWalletWithdrawal(undefined, form('rejected'))
    expect(applyMakeGood).not.toHaveBeenCalled()
  })
  it('refuses a second resolve, so there is no second credit', async () => {
    await resolveWalletWithdrawal(undefined, form('paid'))
    applyMakeGood.mockClear()
    expect(await resolveWalletWithdrawal(undefined, form('paid'))).toEqual({ error: 'This request has already been resolved.' })
    expect(applyMakeGood).not.toHaveBeenCalled()
  })
})
