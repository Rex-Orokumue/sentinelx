import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fakeSupabase } from '@/lib/testing/fake-supabase'

const { notifyInApp } = vi.hoisted(() => ({ notifyInApp: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/notifications/inbox', () => ({ notifyInApp }))
const { pushPrerendered } = vi.hoisted(() => ({ pushPrerendered: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/notifications/push', () => ({ pushPrerendered }))

import { runPayoutWatch } from './payout-watch'

const now = new Date('2027-01-02T00:00:00Z')
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString()
const withdrawal = (id: string, hours: number, status = 'pending') => ({ id, amount: 5000, status, requested_at: hoursAgo(hours), profiles: { username: 'ada' } })

function setup(withdrawals: Record<string, unknown>[], backup: string | null = 'admin-2') {
  const tables = {
    withdrawal_requests: withdrawals,
    user_roles: [{ user_id: 'admin-1', role: 'admin' }, { user_id: 'admin-2', role: 'admin' }, { user_id: 'mod-1', role: 'moderator' }],
    platform_settings: backup ? [{ key: 'payout_backup_admin_id', value: backup }] : ([] as Record<string, unknown>[]),
  }
  const { client } = fakeSupabase(tables, { unique: { platform_settings: ['key'] } })
  return { run: () => runPayoutWatch(client as never, now), tables }
}
const recipients = () => notifyInApp.mock.calls.map((c) => c[0].playerId).sort()

beforeEach(() => vi.clearAllMocks())

describe('runPayoutWatch', () => {
  it('claims nothing when the admins cannot be read or there are none, so the alert is retried', async () => {
    const tables = { withdrawal_requests: [withdrawal('w1', 13)], user_roles: [{ user_id: 'admin-1', role: 'admin' }], platform_settings: [] as Record<string, unknown>[] }
    for (const errors of [['user_roles'], ['platform_settings']]) {
      await expect(runPayoutWatch(fakeSupabase(tables, { errors }).client as never, now)).rejects.toThrow('unavailable')
    }
    tables.user_roles = []
    await expect(runPayoutWatch(fakeSupabase(tables).client as never, now)).rejects.toThrow('no admin')
    expect(tables.platform_settings).toEqual([])
    expect(notifyInApp).not.toHaveBeenCalled()
  })

  it('ignores requests under 12 hours and resolved ones', async () => {
    const { run } = setup([withdrawal('w1', 11.9), withdrawal('w2', 30, 'paid')])
    expect(await run()).toEqual({ alerted: 0 })
    expect(notifyInApp).not.toHaveBeenCalled()
  })

  it('alerts every admin once at 12 hours, never a moderator', async () => {
    const { run } = setup([withdrawal('w1', 12)])
    expect(await run()).toEqual({ alerted: 1 })
    expect(recipients()).toEqual(['admin-1', 'admin-2'])
    expect(pushPrerendered).toHaveBeenCalledTimes(2)
    notifyInApp.mockClear()
    expect(await run()).toEqual({ alerted: 0 })
    expect(notifyInApp).not.toHaveBeenCalled()
  })

  it('tells the backup payer they are up at 20 hours, and the other admins again', async () => {
    const { run, tables } = setup([withdrawal('w1', 21)])
    await run()
    expect(recipients()).toEqual(['admin-1', 'admin-2'])
    const backup = notifyInApp.mock.calls.find((c) => c[0].playerId === 'admin-2')![0]
    expect(backup.title).toContain('backup payer')
    expect(tables.platform_settings.map((r) => r.key)).toContain('payout20:w1')
  })

  it('sends the 20 hour alert after the 12 hour one', async () => {
    const { run, tables } = setup([withdrawal('w1', 13)])
    await run()
    tables.withdrawal_requests[0].requested_at = hoursAgo(20)
    notifyInApp.mockClear()
    expect(await run()).toEqual({ alerted: 1 })
    expect(recipients()).toEqual(['admin-1', 'admin-2'])
  })

  it('still alerts all admins when no backup payer is set, and ignores a backup who is not an admin', async () => {
    await setup([withdrawal('w1', 21)], 'mod-1').run()
    expect(recipients()).toEqual(['admin-1', 'admin-2'])
  })
})
