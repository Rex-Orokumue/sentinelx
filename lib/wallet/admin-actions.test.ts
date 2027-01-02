import { describe, it, expect, vi, beforeEach } from 'vitest'

const state = vi.hoisted(() => ({ client: null as unknown }))
const { revalidatePath, notifyInApp, notifyBoth } = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  notifyInApp: vi.fn().mockResolvedValue(undefined),
  notifyBoth: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('next/cache', () => ({ revalidatePath }))
vi.mock('@/lib/admin/auth', () => ({ requireAdmin: vi.fn().mockResolvedValue({ userId: 'admin-1' }) }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => state.client }))
vi.mock('@/lib/supabase/server', () => ({ createClient: () => state.client }))
vi.mock('@/lib/notifications/inbox', () => ({ notifyInApp }))
vi.mock('@/lib/notifications/send', () => ({ notifyBoth }))
const { applyMakeGood } = vi.hoisted(() => ({ applyMakeGood: vi.fn().mockResolvedValue(undefined) }))
vi.mock('./make-good', () => ({ applyMakeGood }))

import { resolveWalletWithdrawal, adminCreditWallet } from './admin-actions'

// A one-row stand-in that behaves like Postgres where it matters here: a read returns a copy,
// and an update checks its conditions at the moment it writes, not when it is built.
function database({ refundFails = false } = {}) {
  const row: Record<string, unknown> = { id: 'w1', status: 'pending', player_id: 'p1', amount: 5000, admin_note: null }
  const refunds: Record<string, unknown>[] = []
  const client = {
    from: () => {
      const conditions: [string, unknown][] = []
      let patch: Record<string, unknown> | null = null
      const run = () => {
        const matches = conditions.every(([column, value]) => row[column] === value)
        if (patch && matches) Object.assign(row, patch)
        return matches ? { ...row } : null
      }
      const chain = {
        select: () => chain,
        update: (values: Record<string, unknown>) => ((patch = values), chain),
        eq: (column: string, value: unknown) => (conditions.push([column, value]), chain),
        maybeSingle: () => Promise.resolve().then(() => ({ data: run(), error: null })),
        then: (resolve: (v: unknown) => unknown) =>
          Promise.resolve()
            .then(() => {
              const hit = run()
              return { data: hit ? [hit] : [], error: null }
            })
            .then(resolve),
      }
      return chain
    },
    rpc: async (_name: string, args: Record<string, unknown>) => {
      if (refundFails) return { data: null, error: { message: 'wallet down' } }
      refunds.push(args)
      return { data: 5000, error: null }
    },
  }
  state.client = client
  return { row, refunds }
}

const resolve = (action: 'paid' | 'rejected') => {
  const fd = new FormData()
  fd.set('id', 'w1')
  fd.set('action', action)
  fd.set('note', 'wrong account')
  return resolveWalletWithdrawal(undefined, fd)
}
const handled = { error: 'This request has already been resolved.' }

beforeEach(() => vi.clearAllMocks())

describe('resolveWalletWithdrawal', () => {
  it('rejects once, refunds once and tells the player', async () => {
    const { row, refunds } = database()
    expect(await resolve('rejected')).toEqual({ success: true })
    expect(row).toMatchObject({ status: 'rejected', admin_note: 'wrong account' })
    expect(refunds).toEqual([expect.objectContaining({ p_player: 'p1', p_delta: 5000, p_type: 'withdrawal_reversal', p_reference: 'w1' })])
    expect(notifyInApp).toHaveBeenCalledTimes(1)
  })

  it('gives exactly one refund when two admins reject at the same moment', async () => {
    const { refunds } = database()
    const results = await Promise.all([resolve('rejected'), resolve('rejected')])
    expect(results).toContainEqual({ success: true })
    expect(results).toContainEqual(handled)
    expect(refunds).toHaveLength(1)
    expect(notifyInApp).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['paid', 'rejected'],
    ['rejected', 'paid'],
  ] as const)('lets only one of %s and %s win when they arrive together', async (first, second) => {
    const { row, refunds } = database()
    const results = await Promise.all([resolve(first), resolve(second)])
    expect(results).toContainEqual(handled)
    expect(refunds).toHaveLength(row.status === 'rejected' ? 1 : 0)
    expect(notifyBoth.mock.calls.length + notifyInApp.mock.calls.length).toBe(1)
  })

  it('runs the make-good once after marking a request paid, and never for a rejection', async () => {
    database()
    expect(await resolve('paid')).toEqual({ success: true })
    expect(applyMakeGood).toHaveBeenCalledTimes(1)
    expect(applyMakeGood).toHaveBeenCalledWith(state.client, expect.objectContaining({ withdrawalId: 'w1', playerId: 'p1' }))
    applyMakeGood.mockClear()
    database()
    await resolve('rejected')
    expect(applyMakeGood).not.toHaveBeenCalled()
  })

  it('does not run the make-good a second time when the request was already resolved', async () => {
    database()
    await resolve('paid')
    applyMakeGood.mockClear()
    expect(await resolve('paid')).toEqual(handled)
    expect(applyMakeGood).not.toHaveBeenCalled()
  })

  it('tells the admin when the refund fails, and records it on the request', async () => {
    const { row } = database({ refundFails: true })
    const result = await resolve('rejected')
    expect(result?.success).toBeUndefined()
    expect(result?.error).toMatch(/rejected, but the ₦5,000 refund failed/i)
    expect(row.admin_note).toMatch(/wrong account.*REFUND FAILED/)
    // Refreshing would drop the row from the queue and the error with it.
    expect(revalidatePath).not.toHaveBeenCalled()
  })
})

describe('adminCreditWallet', () => {
  const credit = (walletFails: boolean) => {
    state.client = {
      from: () => {
        const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: { id: 'p1' }, error: null }) }
        return chain
      },
      rpc: async () => (walletFails ? { data: null, error: { message: 'wallet down' } } : { data: 7000, error: null }),
    }
    const fd = new FormData()
    fd.set('username', 'ada')
    fd.set('amount', '2000')
    fd.set('note', 'repair')
    return adminCreditWallet(undefined, fd)
  }

  it('reports success and notifies the player when the credit lands', async () => {
    expect(await credit(false)).toEqual({ success: true })
    expect(notifyInApp).toHaveBeenCalledTimes(1)
  })

  it('reports an error and stays silent to the player when the credit fails', async () => {
    const result = await credit(true)
    expect(result?.success).toBeUndefined()
    expect(result?.error).toMatch(/nothing was added/i)
    expect(notifyInApp).not.toHaveBeenCalled()
    expect(revalidatePath).not.toHaveBeenCalled()
  })
})
