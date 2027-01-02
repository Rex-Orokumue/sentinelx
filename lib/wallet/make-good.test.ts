import { describe, it, expect, vi, beforeEach } from 'vitest'

const { recordCoinTransaction } = vi.hoisted(() => ({ recordCoinTransaction: vi.fn() }))
vi.mock('@/lib/coins/service', () => ({ recordCoinTransaction }))
const { notifyInAppOf } = vi.hoisted(() => ({ notifyInAppOf: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/notifications/inbox', () => ({ notifyInAppOf }))
const { pushToPlayer } = vi.hoisted(() => ({ pushToPlayer: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/notifications/push', () => ({ pushToPlayer }))

import { applyMakeGood, MAKE_GOOD_COINS } from './make-good'

const admin = {} as never
const late = { withdrawalId: 'w1', playerId: 'p1', requestedAt: '2027-01-01T00:00:00Z', resolvedAt: '2027-01-02T00:00:01Z' }

beforeEach(() => { vi.clearAllMocks(); recordCoinTransaction.mockResolvedValue(200) })

describe('applyMakeGood', () => {
  it('credits the constant once, keyed by the withdrawal, and apologises', async () => {
    await applyMakeGood(admin, late)
    expect(MAKE_GOOD_COINS).toBe(200)
    expect(recordCoinTransaction).toHaveBeenCalledWith(admin, 'p1', 200, 'payout_make_good', 'w1', expect.any(String))
    expect(notifyInAppOf).toHaveBeenCalledWith('p1', { type: 'payout_late', coins: 200 }, 'wallet_credited', '/dashboard/wallet')
    expect(pushToPlayer).toHaveBeenCalledWith('p1', { type: 'payout_late', coins: 200 }, { url: '/dashboard/wallet' })
  })
  it('does nothing when paid within 24 hours', async () => {
    await applyMakeGood(admin, { ...late, resolvedAt: '2027-01-02T00:00:00Z' })
    expect(recordCoinTransaction).not.toHaveBeenCalled()
    expect(notifyInAppOf).not.toHaveBeenCalled()
  })
  it('sends no apology when the credit did not happen (already given, or failed)', async () => {
    recordCoinTransaction.mockResolvedValue(null)
    await applyMakeGood(admin, late)
    expect(notifyInAppOf).not.toHaveBeenCalled()
  })
})
