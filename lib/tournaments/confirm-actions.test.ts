import { describe, it, expect, vi, beforeEach } from 'vitest'

const REG = '11111111-1111-4111-8111-111111111111'
const rpc = vi.fn()
const state = { userId: 'p1' as string | null, isAdmin: true }
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: () => ({ auth: { getUser: async () => ({ data: { user: state.userId ? { id: state.userId } : null } }) } }),
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: (...a: unknown[]) => rpc(...a) }) }))
vi.mock('@/lib/admin/auth', () => ({
  requireStaff: async () => ({ userId: 'staff-1' }),
  requireAdmin: async () => {
    if (!state.isAdmin) throw new Error('redirect')
    return { userId: 'admin-1' }
  },
}))
vi.mock('@/lib/notifications/send', () => ({ notifyBoth: vi.fn() }))

import { confirmMySpot, staffConfirmEntry, staffReleaseEntry } from './confirm-actions'

const form = (values: Record<string, string>) => {
  const fd = new FormData()
  for (const [k, v] of Object.entries(values)) fd.set(k, v)
  return fd
}
const answer = (status: string) => rpc.mockResolvedValue({ data: { status }, error: null })

beforeEach(() => {
  rpc.mockReset()
  state.userId = 'p1'
  state.isAdmin = true
})

describe('confirmMySpot', () => {
  it('confirms as the signed-in player, never as someone named in the form', async () => {
    answer('ok')
    expect(await confirmMySpot(undefined, form({ registrationId: REG, playerId: 'zz' }))).toEqual({ success: true })
    expect(rpc).toHaveBeenCalledWith('confirm_registration', { p_reg: REG, p_actor: 'p1' })
  })
  it('refuses a signed-out caller', async () => {
    state.userId = null
    expect(await confirmMySpot(undefined, form({ registrationId: REG }))).toEqual({ errorCode: 'login_required' })
    expect(rpc).not.toHaveBeenCalled()
  })
  it('passes on the database refusing another player’s entry', async () => {
    answer('not_owner')
    expect(await confirmMySpot(undefined, form({ registrationId: REG }))).toEqual({ errorCode: 'not_owner' })
  })
})

describe('staff', () => {
  it('needs a note to confirm or release', async () => {
    expect((await staffConfirmEntry(undefined, form({ registrationId: REG, note: ' ' })))?.error).toMatch(/note/i)
    expect((await staffReleaseEntry(undefined, form({ registrationId: REG })))?.error).toMatch(/note/i)
    expect(rpc).not.toHaveBeenCalled()
  })
  it('records the note with a manual confirm', async () => {
    answer('ok')
    await staffConfirmEntry(undefined, form({ registrationId: REG, note: 'Confirmed on WhatsApp' }))
    expect(rpc).toHaveBeenCalledWith('confirm_registration', { p_reg: REG, p_actor: 'staff-1', p_note: 'Confirmed on WhatsApp' })
  })
  it('lets only an admin release, because it refunds money', async () => {
    answer('released')
    expect(await staffReleaseEntry(undefined, form({ registrationId: REG, note: 'Asked to leave' }))).toEqual({ success: true })
    expect(rpc).toHaveBeenCalledWith('release_unconfirmed_registration', { p_reg: REG, p_reason: 'admin: Asked to leave' })
    state.isAdmin = false
    rpc.mockClear()
    await expect(staffReleaseEntry(undefined, form({ registrationId: REG, note: 'x' }))).rejects.toThrow()
    expect(rpc).not.toHaveBeenCalled()
  })
  it('explains why a release was refused', async () => {
    answer('fixtures_exist')
    expect((await staffReleaseEntry(undefined, form({ registrationId: REG, note: 'x' })))?.error).toMatch(/fixtures/i)
  })
})
