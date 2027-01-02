import { describe, it, expect, vi } from 'vitest'

const { authenticate } = vi.hoisted(() => ({ authenticate: vi.fn() }))
vi.mock('../auth', () => ({ authenticate, optionalAuth: vi.fn() }))
const { performCheckIn } = vi.hoisted(() => ({ performCheckIn: vi.fn() }))
vi.mock('@/lib/matches/check-in-service', () => ({ performCheckIn }))

import { checkInEndpoint } from './check-in'

function postReq() {
  return new Request('https://x.test/api/mobile/v1/matches/m1/check-in', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
}

describe('checkInEndpoint', () => {
  it('returns {success: true} and calls performCheckIn with ctx pieces + params.id', async () => {
    authenticate.mockResolvedValue({ userId: 'u1', admin: 'admin', userClient: 'sb' })
    performCheckIn.mockResolvedValue({ ok: true })
    const res = await checkInEndpoint.handler(postReq(), { params: { id: 'm1' } })
    expect(performCheckIn).toHaveBeenCalledWith('sb', 'admin', 'u1', 'm1')
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ success: true })
  })

  it('maps not_match_day to a 400', async () => {
    authenticate.mockResolvedValue({ userId: 'u1', admin: 'admin', userClient: 'sb' })
    performCheckIn.mockResolvedValue({ ok: false, errorCode: 'not_match_day' })
    const res = await checkInEndpoint.handler(postReq(), { params: { id: 'm1' } })
    expect(res.status).toBe(400)
    expect((await res.json()).error.code).toBe('not_match_day')
  })
})

describe('checkInEndpoint windowed errors', () => {
  it('says when check-in opens', async () => {
    authenticate.mockResolvedValue({ userId: 'u1', admin: 'admin', userClient: 'sb' })
    performCheckIn.mockResolvedValue({ ok: false, errorCode: 'check_in_too_early', opensAt: '2027-03-05T18:45:00.000Z' })
    const res = await checkInEndpoint.handler(postReq(), { params: { id: 'm1' } })
    expect(res.status).toBe(400)
    const { error } = await res.json()
    expect(error.code).toBe('check_in_too_early')
    expect(error.message).toBe('Check-in opens at 19:45 WAT.')
  })

  it('maps a closed window to 409', async () => {
    authenticate.mockResolvedValue({ userId: 'u1', admin: 'admin', userClient: 'sb' })
    performCheckIn.mockResolvedValue({ ok: false, errorCode: 'check_in_window_closed' })
    const res = await checkInEndpoint.handler(postReq(), { params: { id: 'm1' } })
    expect(res.status).toBe(409)
  })
})
