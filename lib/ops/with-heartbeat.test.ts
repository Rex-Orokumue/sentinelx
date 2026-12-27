import { beforeEach, describe, expect, it, vi } from 'vitest'

const recordHeartbeat = vi.fn((_job: string, _outcome: unknown) => Promise.resolve())
vi.mock('./heartbeat', () => ({ recordHeartbeat: (job: string, outcome: unknown) => recordHeartbeat(job, outcome) }))

import { withHeartbeat } from './with-heartbeat'

const request = new Request('http://localhost/api/cron/x', { method: 'POST' })
const run = (response: Response) => withHeartbeat('x', async () => response)(request)

beforeEach(() => recordHeartbeat.mockClear())

describe('withHeartbeat', () => {
  it('records success and returns the very same response', async () => {
    const response = Response.json({ done: 1 })
    expect(await run(response)).toBe(response)
    expect(recordHeartbeat.mock.calls).toEqual([['x', { ok: true }]])
  })

  it('records a failing response as an error', async () => {
    await run(new Response(null, { status: 500 }))
    expect(recordHeartbeat.mock.calls).toEqual([['x', { ok: false, error: 'HTTP 500' }]])
  })

  it('records nothing for an unauthorized call', async () => {
    await run(new Response('Unauthorized', { status: 401 }))
    expect(recordHeartbeat).not.toHaveBeenCalled()
  })

  it('records a thrown error and rethrows it', async () => {
    const handler = withHeartbeat('x', async () => { throw new Error('boom') })
    await expect(handler(request)).rejects.toThrow('boom')
    expect(recordHeartbeat.mock.calls).toEqual([['x', { ok: false, error: 'boom' }]])
  })

  it('does not wait for the write, so a slow database cannot slow a job', async () => {
    recordHeartbeat.mockReturnValueOnce(new Promise<void>(() => {}))
    expect((await run(Response.json({}))).status).toBe(200)
  })
})
