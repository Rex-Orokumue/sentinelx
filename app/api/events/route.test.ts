import { beforeEach, describe, expect, it, vi } from 'vitest'

const insert = vi.fn(async (_row: unknown): Promise<{ error: unknown }> => ({ error: null }))
let user: { id: string } | null = null

let full = false
const noteInserted = vi.fn()
vi.mock('@/lib/analytics/capacity', () => ({ eventsFull: async () => full, noteInserted: () => noteInserted() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => ({ insert }) }) }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: () => ({ auth: { getUser: async () => ({ data: { user } }) } }),
}))

import { POST } from './route'

const PHONE = 'Mozilla/5.0 (Linux; Android 13) Chrome/120 Mobile'
const send = (payload: unknown, ua = PHONE, ip?: string) =>
  POST(new Request('http://localhost/api/events', {
    method: 'POST',
    headers: { 'user-agent': ua, origin: 'http://localhost', ...(ip ? { 'x-forwarded-for': ip } : {}) },
    body: typeof payload === 'string' ? payload : JSON.stringify(payload),
  }))
const event = (anon: string, over: Record<string, unknown> = {}) => ({ name: 'join_click', anon_id: anon, ...over })

beforeEach(() => {
  insert.mockClear()
  insert.mockResolvedValue({ error: null })
  user = null
  full = false
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'http://localhost')
})

describe('POST /api/events', () => {
  it('ignores bots', async () => {
    expect((await send(event('anon-bot-1'), 'Googlebot/2.1')).status).toBe(204)
    expect(insert).not.toHaveBeenCalled()
  })

  it('inserts one row, with no user when signed out', async () => {
    const res = await send(event('anon-row-1', { path: '/tournaments/x', locale: 'en', props: { cup_slug: 'x' } }))
    expect(res.status).toBe(204)
    expect(insert).toHaveBeenCalledTimes(1)
    expect(insert.mock.calls[0][0]).toEqual({
      name: 'join_click', anon_id: 'anon-row-1', user_id: null, path: '/tournaments/x', locale: 'en',
      props: { cup_slug: 'x' },
    })
  })

  it('takes the user from the session, never from the body', async () => {
    user = { id: 'real-user' }
    await send(event('anon-user-1', { user_id: 'forged' }))
    expect(insert.mock.calls[0][0]).toMatchObject({ user_id: 'real-user' })
  })

  it('answers 400 to a malformed or oversized body', async () => {
    expect((await send('{')).status).toBe(400)
    expect((await send(event('anon-big-1', { path: 'x'.repeat(3000) }))).status).toBe(400)
    expect(insert).not.toHaveBeenCalled()
  })

  it('answers 429 over the limit without inserting', async () => {
    for (let i = 0; i < 30; i++) expect((await send(event('anon-limit-1'))).status).toBe(204)
    insert.mockClear()
    expect((await send(event('anon-limit-1'))).status).toBe(429)
    expect(insert).not.toHaveBeenCalled()
  })

  it('swallows an insert failure and logs nothing identifying', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    insert.mockResolvedValueOnce({ error: { message: 'duplicate key anon-fail-1' } })
    expect((await send(event('anon-fail-1'))).status).toBe(204)
    insert.mockRejectedValueOnce(new Error('network anon-fail-2'))
    expect((await send(event('anon-fail-2'))).status).toBe(204)
    expect(warn).toHaveBeenCalledTimes(2)
    expect(JSON.stringify(warn.mock.calls)).not.toContain('anon-fail')
    warn.mockRestore()
  })

  it('stops a flood with rotating anon ids without using up the room for others', async () => {
    const flood: number[] = []
    for (let i = 0; i < 700; i++) {
      flood.push((await send(event(`anon-flood-${i}`), PHONE, `10.0.0.${i % 250}, 41.58.9.9`)).status)
    }
    expect(flood.filter((status) => status === 204)).toHaveLength(120)
    expect(flood.filter((status) => status === 429)).toHaveLength(580)
    expect((await send(event('anon-other-1'), PHONE, '102.89.1.1')).status).toBe(204)
  })

  it('refuses a request from another site', async () => {
    const res = await POST(new Request('http://localhost/api/events', {
      method: 'POST',
      headers: { 'user-agent': PHONE, origin: 'https://evil.example' },
      body: JSON.stringify(event('anon-cross-1')),
    }))
    expect(res.status).toBe(403)
    expect(insert).not.toHaveBeenCalled()
  })

  it('rejects a declared oversize without reading the body', async () => {
    const request = new Request('http://localhost/api/events', {
      method: 'POST',
      headers: { 'user-agent': PHONE, origin: 'http://localhost', 'content-length': '999999' },
      body: 'x',
    })
    expect((await POST(request)).status).toBe(400)
    expect(request.bodyUsed).toBe(false)
  })

  it('stops reading an undeclared upload once it is too big', async () => {
    let pulled = 0
    const body = new ReadableStream({
      pull(controller) {
        if (++pulled > 1000) return controller.close()
        controller.enqueue(new Uint8Array(1024))
      },
    })
    const res = await POST(new Request('http://localhost/api/events', {
      method: 'POST',
      headers: { 'user-agent': PHONE, origin: 'http://localhost' },
      body,
      duplex: 'half',
    } as RequestInit))
    expect(res.status).toBe(400)
    expect(pulled).toBeLessThan(10)
  })

  it('records nothing once the table is full, and tells the sender nothing', async () => {
    full = true
    expect((await send(event('anon-full-1'))).status).toBe(204)
    expect(insert).not.toHaveBeenCalled()
  })

  it('stops one address after 20,000 events in a day', async () => {
    vi.useFakeTimers({ now: Date.UTC(2030, 0, 5) })
    let accepted = 0
    for (let i = 0; i < 20_100; i++) {
      if (i % 100 === 0) vi.setSystemTime(Date.UTC(2030, 0, 5) + (i / 100) * 61_000)
      if ((await send(event(`anon-day-${i}`), PHONE, '41.58.1.1')).status === 204) accepted++
    }
    expect(accepted).toBe(20_000)
    expect((await send(event('anon-day-other'), PHONE, '102.89.2.2')).status).toBe(204)
    vi.useRealTimers()
  }, 60_000)

  it('never stores or logs the address or its hash', async () => {
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {})
    insert.mockResolvedValueOnce({ error: { message: 'boom' } })
    await send(event('anon-priv-1'), PHONE, '102.89.7.7')
    await send(event('anon-priv-2'), PHONE, '102.89.7.7')
    const written = JSON.stringify([insert.mock.calls, log.mock.calls])
    expect(written).not.toContain('102.89')
    expect(written).not.toMatch(/src:|[0-9a-f]{64}/)
    log.mockRestore()
  })
})
