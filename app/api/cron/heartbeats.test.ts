import { beforeEach, describe, expect, it, vi, beforeAll } from 'vitest'
import { CRON_JOBS } from '@/lib/ops/cron-jobs'

const recordHeartbeat = vi.fn((_job: string, _outcome: unknown) => Promise.resolve())
vi.mock('@/lib/ops/heartbeat', () => ({ recordHeartbeat: (job: string, outcome: unknown) => recordHeartbeat(job, outcome) }))
// Every job creates this client right after the secret check, so making it fail
// drives each route down its failure path without any job-specific setup.
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => { throw new Error('db down') } }))

const jobs = CRON_JOBS.filter((job) => job.route).map((job) => job.job)
const call = async (job: string, bearer: string) => {
  const { POST } = await import(`./${job}/route.ts`)
  return POST(new Request(`http://localhost/api/cron/${job}`, { method: 'POST', headers: { authorization: `Bearer ${bearer}` } }))
}

beforeEach(() => {
  recordHeartbeat.mockClear()
  vi.stubEnv('CRON_SECRET', 'sekret')
})

// Loading the code under test can take longer than one test's time limit on a
// cold, busy run, so it is loaded once here.
beforeAll(async () => {
  for (const job of jobs) await import(`./${job}/route.ts`)
}, 180_000)

describe.each(jobs)('cron route %s', (job) => {
  it('records its failure under its own name', async () => {
    await expect(call(job, 'sekret')).rejects.toThrow('db down')
    expect(recordHeartbeat.mock.calls).toEqual([[job, { ok: false, error: 'db down' }]])
  }, 30_000)

  it('records nothing without the secret', async () => {
    expect((await call(job, 'wrong')).status).toBe(401)
    expect(recordHeartbeat).not.toHaveBeenCalled()
  }, 30_000)
})
