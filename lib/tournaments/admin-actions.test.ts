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

import { createTournament, openRegistration, updateTournament } from './admin-actions'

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

describe('openRegistration', () => {
  const draft = {
    id: 'c1', status: 'draft', title: 'DLS Cup', game_id: 'g1', max_players: 16, registration_fee: 500, prize_pool: 4000,
    registration_start: '2027-01-04T08:00:00Z', registration_end: '2027-01-10T20:00:00Z',
    tournament_start: '2027-01-11T17:00:00Z', tournament_end: '2027-01-17T20:00:00Z',
  }
  const publish = () => { const fd = new FormData(); fd.set('id', 'c1'); return openRegistration(undefined, fd) }

  it('creates the promo checklist once', async () => {
    tables.tournaments = [{ ...draft }]
    tables.tournament_promo_steps = []
    expect(await publish()).toEqual({ success: true })
    expect(tables.tournament_promo_steps).toHaveLength(8)
    tables.tournaments[0].status = 'draft'
    await publish()
    expect(tables.tournament_promo_steps).toHaveLength(8)
  })
})

describe('updateTournament', () => {
  it('moves the unfinished promo steps with the new dates and leaves ticked ones', async () => {
    tables.tournaments = [{ id: 'c1', status: 'registration_open', slug: 'dls-cup' }]
    tables.tournament_promo_steps = [
      { tournament_id: 'c1', step_key: 'last_call', due_at: '2027-01-07T14:00:00.000Z', done_at: null },
      { tournament_id: 'c1', step_key: 'announce_community', due_at: '2027-01-04T08:00:00.000Z', done_at: '2027-01-04T09:00:00.000Z' },
    ]
    expect(await updateTournament(undefined, form({ id: 'c1', registrationStart: '2027-01-05T09:00', registrationEnd: '2027-01-14T21:00' }))).toEqual({ success: true })
    const due = (key: string) => tables.tournament_promo_steps.find((s) => s.step_key === key)!.due_at
    expect(due('last_call')).toBe('2027-01-14T14:00:00.000Z')
    expect(due('announce_community')).toBe('2027-01-04T08:00:00.000Z')
  })
  it('does not give a cup without a checklist one', async () => {
    tables.tournaments = [{ id: 'c1', status: 'draft', slug: 'dls-cup' }]
    tables.tournament_promo_steps = []
    await updateTournament(undefined, form({ id: 'c1', registrationStart: '2027-01-05T09:00' }))
    expect(tables.tournament_promo_steps).toEqual([])
  })
})
