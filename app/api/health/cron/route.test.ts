import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CRON_JOBS } from '@/lib/ops/cron-jobs'

let result: { data: unknown[] | null; error: unknown }
let rows: number | null = 0
vi.mock('@/lib/analytics/capacity', () => ({ MAX_EVENT_ROWS: 500_000, countEvents: async () => rows }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => ({ select: async () => result }) }) }))

import { GET } from './route'

const get = (authorization?: string) =>
  GET(new Request('http://localhost/api/health/cron', { headers: authorization ? { authorization } : {} }))
const fresh = () => CRON_JOBS.filter((j) => j.route).map((j) => ({
  job: j.job, last_ok_at: new Date().toISOString(), last_status: 'ok', last_error: null, updated_at: new Date().toISOString(),
}))

beforeEach(() => {
  vi.stubEnv('CRON_SECRET', 'sekret')
  result = { data: fresh(), error: null }
  rows = 0
})

describe('GET /api/health/cron', () => {
  it('refuses without the cron secret', async () => {
    expect((await get()).status).toBe(401)
    expect((await get('Bearer wrong')).status).toBe(401)
    vi.stubEnv('CRON_SECRET', '')
    expect((await get('Bearer ')).status).toBe(401)
  })

  it('is 200 with every job when nothing is overdue', async () => {
    const res = await get('Bearer sekret')
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.status).toBe('ok')
    expect(json.jobs).toHaveLength(CRON_JOBS.length)
  })

  it('is 503 when a job is overdue', async () => {
    result = { data: fresh().slice(1), error: null }
    const res = await get('Bearer sekret')
    expect(res.status).toBe(503)
    expect((await res.json()).status).toBe('degraded')
  })

  it('warns and reports degraded when the events table is full', async () => {
    rows = 500_000
    const res = await get('Bearer sekret')
    expect(res.status).toBe(503)
    expect((await res.json()).warnings).toEqual(['analytics_events_full'])
  })

  it('reports a full table and an overdue job together', async () => {
    rows = 500_000
    result = { data: fresh().slice(1), error: null }
    const json = await (await get('Bearer sekret')).json()
    expect(json.warnings).toEqual(['analytics_events_full', `cron_overdue:${fresh()[0].job}`])
  })

  it('warns when the events table cannot be counted', async () => {
    rows = null
    const res = await get('Bearer sekret')
    expect(res.status).toBe(503)
    expect((await res.json()).warnings).toEqual(['analytics_events_uncounted'])
  })

  it('still reports a full table when the heartbeats cannot be read', async () => {
    rows = 500_000
    result = { data: null, error: { message: 'boom' } }
    const json = await (await get('Bearer sekret')).json()
    expect(json).toEqual({ status: 'degraded', warnings: ['analytics_events_full', 'heartbeats_unreadable'] })
  })

  it('is 503 when the heartbeats cannot be read', async () => {
    result = { data: null, error: { message: 'boom' } }
    expect(await (await get('Bearer sekret')).json()).toEqual({ status: 'degraded', warnings: ['heartbeats_unreadable'] })
  })
})
