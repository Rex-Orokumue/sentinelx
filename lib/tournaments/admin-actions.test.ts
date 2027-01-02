import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fakeSupabase } from '@/lib/testing/fake-supabase'

const state = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: () => state.client }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => state.client }))
vi.mock('@/lib/admin/auth', () => ({ requireStaff: vi.fn().mockResolvedValue({ isAdmin: true }), requireAdmin: vi.fn() }))
vi.mock('@/lib/admin/wallet-actions', () => ({ manualCreditWallet: vi.fn() }))
vi.mock('@/lib/matches/verify-actions', () => ({ recomputeGroupStats: vi.fn() }))
vi.mock('@/lib/notifications/inbox', () => ({ broadcastInApp: vi.fn() }))
vi.mock('@/lib/notifications/push', () => ({ broadcastPush: vi.fn() }))

import { createTournament } from './admin-actions'

const tables: Record<string, Record<string, unknown>[]> = {}
function form(extra: Record<string, string>) {
  const fd = new FormData()
  const base = { title: 'DLS Cup', gameId: '11111111-1111-4111-8111-111111111111', registrationFee: '500', prizePool: '6000', maxPlayers: '24' }
  for (const [k, v] of Object.entries({ ...base, ...extra })) fd.set(k, v)
  return fd
}
beforeEach(() => { tables.tournaments = []; state.client = fakeSupabase(tables).client })

describe('createTournament', () => {
  it('stores the typed WAT times as the matching instants', async () => {
    await createTournament(undefined, form({ registrationStart: '2027-01-04T09:00', registrationEnd: '2027-01-07T21:00' }))
    expect(tables.tournaments[0]).toMatchObject({ registration_start: '2027-01-04T08:00:00.000Z', registration_end: '2027-01-07T20:00:00.000Z', tournament_start: null })
  })
  it('saves the sponsor', async () => {
    await createTournament(undefined, form({ sponsorName: 'Zolarux', sponsorAmount: '2000' }))
    expect(tables.tournaments[0]).toMatchObject({ sponsor_name: 'Zolarux', sponsor_amount: 2000 })
  })
  it('requires a sponsor name with a sponsor amount', async () => {
    expect(await createTournament(undefined, form({ sponsorAmount: '2000' }))).toEqual({ error: 'Name the sponsor.' })
    expect(tables.tournaments).toEqual([])
  })
  it('defaults to no sponsor', async () => {
    await createTournament(undefined, form({}))
    expect(tables.tournaments[0]).toMatchObject({ sponsor_name: null, sponsor_amount: 0 })
  })
})
