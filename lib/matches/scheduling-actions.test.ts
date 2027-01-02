import { beforeEach, describe, it, expect, vi } from 'vitest'

const getUser = vi.fn()
const propose = vi.fn(async (..._a: unknown[]) => ({ ok: true }) as unknown)
const respond = vi.fn(async (..._a: unknown[]) => ({ ok: true }) as unknown)
const withdraw = vi.fn(async (..._a: unknown[]) => ({ ok: true }) as unknown)
const rpc = vi.fn(async (..._a: unknown[]) => ({ data: { status: 'ok' }, error: null }) as unknown)
const revalidatePath = vi.fn()
const requireStaff = vi.fn(async () => ({ userId: 'staff1' }))

vi.mock('next/cache', () => ({ revalidatePath: (p: string) => revalidatePath(p) }))
vi.mock('@/lib/supabase/server', () => ({ createClient: () => ({ auth: { getUser } }) }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: (...a: unknown[]) => rpc(...a) }) }))
vi.mock('@/lib/admin/auth', () => ({ requireStaff: () => requireStaff() }))
vi.mock('./scheduling-service', () => ({
  performProposeTimes: (...a: unknown[]) => propose(...a),
  performRespond: (...a: unknown[]) => respond(...a),
  performWithdraw: (...a: unknown[]) => withdraw(...a),
}))

import { proposeMatchTimes, respondToMatchTime, withdrawMatchTimes, staffSetAgreedAt } from './scheduling-actions'

const MATCH = '11111111-1111-4111-8111-111111111111'
const PROPOSAL = '22222222-2222-4222-8222-222222222222'
function form(entries: [string, string][]) {
  const f = new FormData()
  for (const [k, v] of entries) f.append(k, v)
  return f
}

beforeEach(() => {
  vi.clearAllMocks()
  getUser.mockResolvedValue({ data: { user: { id: 'p1' } } })
})

describe('player actions', () => {
  it('require a signed-in user', async () => {
    getUser.mockResolvedValue({ data: { user: null } })
    expect(await proposeMatchTimes(undefined, form([['matchId', MATCH], ['slot', '2027-03-05T19:00:00.000Z']]))).toEqual({ errorCode: 'login_required' })
    expect(await respondToMatchTime(undefined, form([['matchId', MATCH], ['proposalId', PROPOSAL], ['action', 'accept']]))).toEqual({ errorCode: 'login_required' })
    expect(await withdrawMatchTimes(undefined, form([['matchId', MATCH]]))).toEqual({ errorCode: 'login_required' })
    expect(propose).not.toHaveBeenCalled()
  })

  it('collect several slots, including a typed WAT time, and revalidate', async () => {
    const f = form([['matchId', MATCH], ['slot', '2027-03-05T19:00:00.000Z'], ['customSlot', '2027-03-05T18:00']])
    expect(await proposeMatchTimes(undefined, f)).toEqual({ success: true })
    expect(propose.mock.calls[0]?.slice(2)).toEqual(['p1', MATCH, ['2027-03-05T19:00:00.000Z', '2027-03-05T17:00:00.000Z']])
    expect(revalidatePath).toHaveBeenCalledWith(`/matches/${MATCH}`)
    expect(revalidatePath).toHaveBeenCalledWith('/dashboard/matches')
  })

  it('reject junk input', async () => {
    expect(await proposeMatchTimes(undefined, form([['matchId', 'nope']]))).toEqual({ errorCode: 'failed' })
    expect(await respondToMatchTime(undefined, form([['matchId', MATCH], ['proposalId', PROPOSAL], ['action', 'delete']]))).toEqual({ errorCode: 'failed' })
    expect(await proposeMatchTimes(undefined, form([['matchId', MATCH]]))).toEqual({ errorCode: 'bad_slots' })
  })

  it('surface the service error code', async () => {
    respond.mockResolvedValueOnce({ ok: false, errorCode: 'expired' })
    expect(await respondToMatchTime(undefined, form([['matchId', MATCH], ['proposalId', PROPOSAL], ['action', 'accept']]))).toEqual({ errorCode: 'expired' })
  })
})

describe('staffSetAgreedAt', () => {
  it('requires a note', async () => {
    expect(await staffSetAgreedAt(undefined, form([['matchId', MATCH], ['agreedAt', '2027-03-05T20:00'], ['note', '  ']]))).toEqual({ error: 'Add a note saying why.' })
    expect(requireStaff).toHaveBeenCalled()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('sets a WAT time through the function', async () => {
    expect(await staffSetAgreedAt(undefined, form([['matchId', MATCH], ['agreedAt', '2027-03-05T20:00'], ['note', 'WhatsApp']]))).toEqual({ success: true })
    expect(rpc).toHaveBeenCalledWith('staff_set_agreed_at', { p_match: MATCH, p_actor: 'staff1', p_at: '2027-03-05T19:00:00.000Z', p_note: 'WhatsApp' })
  })

  it('clears on an empty time and explains a refusal', async () => {
    rpc.mockResolvedValueOnce({ data: { status: 'locked' }, error: null })
    expect(await staffSetAgreedAt(undefined, form([['matchId', MATCH], ['agreedAt', ''], ['note', 'x']]))).toEqual({
      error: 'Check-in has already opened, so the time can be changed but not cleared.',
    })
    expect(rpc).toHaveBeenCalledWith('staff_set_agreed_at', { p_match: MATCH, p_actor: 'staff1', p_at: null, p_note: 'x' })
  })
})
