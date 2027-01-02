import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/notifications/send', () => ({ notifyBoth: vi.fn() }))
vi.mock('@/lib/notifications/claim', () => ({ claimNotification: vi.fn().mockResolvedValue(true) }))

import { runConfirmToPlay } from './confirm-run'

type Row = Record<string, unknown>
let db: Record<string, Row[]>
const rpc = vi.fn()

function from(table: string) {
  const filters: ((r: Row) => boolean)[] = []
  let patch: Row | null = null
  const q: Record<string, unknown> = {}
  q.select = () => q
  q.eq = (c: string, v: unknown) => (filters.push((r) => r[c] === v), q)
  q.in = (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q)
  q.is = (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), q)
  q.gt = (c: string, v: string) => (filters.push((r) => (r[c] as string) > v), q)
  q.lte = (c: string, v: string) => (filters.push((r) => (r[c] as string) <= v), q)
  q.limit = () => q
  q.update = (p: Row) => ((patch = p), q)
  q.then = (resolve: (v: unknown) => void) => {
    const hit = (db[table] ?? []).filter((r) => filters.every((f) => f(r)))
    if (patch) hit.forEach((r) => Object.assign(r, patch))
    resolve({ data: hit, error: null })
  }
  return q
}
const admin = { from, rpc: (...a: unknown[]) => rpc(...a) } as never
const now = new Date('2027-03-01T12:00:00.000Z')
const cup = (over: Row = {}): Row => ({
  id: 't1', title: 'Cup', slug: 'cup', requires_confirmation: true, entry_unit: 'solo', invitation_only: false,
  status: 'registration_closed', tournament_start: '2027-03-03T12:00:00.000Z', ...over,
})

beforeEach(() => {
  rpc.mockReset()
  db = {
    tournaments: [cup()],
    tournament_registrations: [{ id: 'r1', tournament_id: 't1', player_id: 'p1', status: 'active', payment_status: 'paid', confirmed_at: null, confirm_requested_at: null }],
    matches: [],
    tournament_entrants: [],
  }
})

describe('runConfirmToPlay', () => {
  it('asks an unconfirmed entrant', async () => {
    expect((await runConfirmToPlay(admin, now)).asked).toBe(1)
  })

  it('leaves invitation cups alone', async () => {
    db.tournaments = [cup({ invitation_only: true })]
    expect((await runConfirmToPlay(admin, now)).asked).toBe(0)
  })

  it('does not threaten release once fixtures are drawn', async () => {
    db.matches = [{ id: 'm1', tournament_id: 't1' }]
    expect((await runConfirmToPlay(admin, now)).asked).toBe(0)
  })

  it('does not threaten release once a points-race field is set', async () => {
    db.tournament_entrants = [{ id: 'e1', tournament_id: 't1' }]
    expect((await runConfirmToPlay(admin, now)).asked).toBe(0)
  })

  it('keeps releasing the others when one release fails, then reports the failure', async () => {
    const due = (id: string) => ({ id, tournament_id: 't1', player_id: `p${id}`, status: 'active', payment_status: 'paid', confirmed_at: null, confirm_requested_at: '2027-02-28T00:00:00.000Z' })
    db.tournament_registrations = [due('r1'), due('r2')]
    db.tournaments = [cup({ tournament_start: '2027-03-02T10:00:00.000Z' })]
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'boom' } }).mockResolvedValueOnce({ data: { status: 'released' }, error: null })
    await expect(runConfirmToPlay(admin, now)).rejects.toThrow(/release failed for 1 entries/)
    expect(rpc).toHaveBeenCalledTimes(2)
  })
})
