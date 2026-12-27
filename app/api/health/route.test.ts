import { afterEach, describe, expect, it, vi } from 'vitest'

let ping: () => Promise<{ error: unknown }> = async () => ({ error: null })
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: () => ({ select: () => ({ limit: () => ping() }) }) }),
}))

import { GET } from './route'

const body = async (res: Response) => [res.status, await res.json()]

afterEach(() => {
  ping = async () => ({ error: null })
  vi.useRealTimers()
})

describe('GET /api/health', () => {
  it('says ok and nothing else', async () => {
    const res = await GET()
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await body(res)).toEqual([200, { status: 'ok' }])
  })

  it('says degraded, without detail, when the database errors or throws', async () => {
    ping = async () => ({ error: { message: 'secret internals' } })
    expect(await body(await GET())).toEqual([503, { status: 'degraded' }])
    ping = async () => { throw new Error('boom') }
    expect(await body(await GET())).toEqual([503, { status: 'degraded' }])
  })

  it('gives up on a hanging database after 3 seconds', async () => {
    vi.useFakeTimers()
    ping = () => new Promise(() => {})
    const res = GET()
    await vi.advanceTimersByTimeAsync(3000)
    expect(await body(await res)).toEqual([503, { status: 'degraded' }])
  })
})
