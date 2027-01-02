import { describe, it, expect, vi, beforeEach } from 'vitest'

const notifyBoth = vi.fn()
vi.mock('@/lib/notifications/send', () => ({ notifyBoth: (...a: unknown[]) => notifyBoth(...a) }))

import { offerNextSpot, sweepWaitlistOffers, acceptSpotOffer, loadMyWaitlist } from './waitlist-offer-service'

type Row = Record<string, unknown>
let db: Record<string, Row[]>
const rpc = vi.fn()
function from(table: string) {
  const filters: ((r: Row) => boolean)[] = []
  const q: Record<string, unknown> = {}
  q.select = () => q
  q.order = () => q
  q.eq = (c: string, v: unknown) => (filters.push((r) => r[c] === v), q)
  q.in = (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q)
  q.is = (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), q)
  const rows = () => (db[table] ?? []).filter((r) => filters.every((f) => f(r)))
  q.maybeSingle = async () => ({ data: rows()[0] ?? null })
  q.then = (resolve: (v: unknown) => void) => resolve({ data: rows() })
  return q
}
const admin = { from, rpc: (...a: unknown[]) => rpc(...a) } as never
const expires = '2027-03-04T17:00:00.000Z'
const offered = { data: { status: 'offered', registration_id: 'w1', player_id: 'p1', expires_at: expires }, error: null }
const answer = (status: string) => ({ data: { status }, error: null })

beforeEach(() => {
  notifyBoth.mockClear()
  rpc.mockReset()
  db = { tournaments: [{ id: 't1', title: 'Cup', slug: 'cup', registration_fee: 0, entry_unit: 'solo', status: 'registration_open' }] }
})

describe('offerNextSpot', () => {
  it('tells the player who was offered, with the expiry in WAT', async () => {
    rpc.mockResolvedValue(offered)
    expect(await offerNextSpot(admin, 't1')).toBe('offered')
    expect(notifyBoth.mock.calls[0]?.[0]).toBe('p1')
    expect(notifyBoth.mock.calls[0]?.[1]).toEqual({ type: 'spot_offered', tournament: 'Cup', when: 'Thu 18:00' })
  })
  it('says nothing when no spot was offered', async () => {
    rpc.mockResolvedValue(answer('full'))
    expect(await offerNextSpot(admin, 't1')).toBe('full')
    expect(notifyBoth).not.toHaveBeenCalled()
  })
})

describe('sweepWaitlistOffers', () => {
  it('offers every free spot, one player each, and skips cups with nobody waiting', async () => {
    db.tournament_registrations = [{ tournament_id: 't1', status: 'waitlisted', offered_at: null }]
    rpc.mockResolvedValueOnce(offered).mockResolvedValueOnce(offered).mockResolvedValue(answer('none'))
    expect(await sweepWaitlistOffers(admin)).toBe(2)
    rpc.mockClear()
    db.tournament_registrations = []
    expect(await sweepWaitlistOffers(admin)).toBe(0)
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('acceptSpotOffer', () => {
  it('accepts as the signed-in player', async () => {
    rpc.mockResolvedValue(answer('ok'))
    expect(await acceptSpotOffer(admin, 'p1', 'w1')).toBe('ok')
    expect(rpc).toHaveBeenCalledWith('accept_waitlist_offer', { p_reg: 'w1', p_actor: 'p1' })
  })
})

describe('loadMyWaitlist', () => {
  it('gives the position and a live offer only', async () => {
    const waiting = (id: string, player: string, registered: string, over: Row = {}) => ({
      id, player_id: player, tournament_id: 't1', status: 'waitlisted', registered_at: registered, offered_at: null,
      offer_expires_at: null, tournament: { title: 'Cup', slug: 'cup' }, ...over,
    })
    const future = new Date(Date.now() + 3_600_000).toISOString()
    db.tournament_registrations = [
      waiting('w1', 'p1', '2027-01-01', { offered_at: '2027-01-01', offer_expires_at: future }),
      waiting('w2', 'p2', '2027-01-02'),
    ]
    expect(await loadMyWaitlist(admin, 'p1')).toEqual([{ registrationId: 'w1', title: 'Cup', position: 1, offerExpiresAt: future }])
    expect(await loadMyWaitlist(admin, 'p2')).toEqual([{ registrationId: 'w2', title: 'Cup', position: 2, offerExpiresAt: null }])
  })
})
