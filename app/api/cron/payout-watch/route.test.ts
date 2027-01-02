import { describe, it, expect, vi, beforeEach } from 'vitest'

const { runPayoutWatch } = vi.hoisted(() => ({ runPayoutWatch: vi.fn().mockResolvedValue({ alerted: 2 }) }))
vi.mock('@/lib/wallet/payout-watch', () => ({ runPayoutWatch }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/ops/heartbeat', () => ({ recordHeartbeat: vi.fn(() => Promise.resolve()) }))

import { POST } from './route'

const call = (bearer: string) =>
  POST(new Request('http://localhost/api/cron/payout-watch', { method: 'POST', headers: { authorization: `Bearer ${bearer}` } }))

beforeEach(() => { vi.clearAllMocks(); vi.stubEnv('CRON_SECRET', 'sekret') })

describe('payout-watch route', () => {
  it('runs with the secret', async () => {
    const res = await call('sekret')
    expect(await res.json()).toEqual({ alerted: 2 })
  })
  it('refuses without it', async () => {
    expect((await call('wrong')).status).toBe(401)
    expect(runPayoutWatch).not.toHaveBeenCalled()
  })
})
