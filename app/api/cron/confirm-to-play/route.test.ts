import { describe, it, expect, vi, beforeEach } from 'vitest'

const notifyBoth = vi.fn()
const claimed = new Set<string>()
const rpc = vi.fn()
vi.mock('@/lib/notifications/send', () => ({ notifyBoth: (...a: unknown[]) => notifyBoth(...a) }))
vi.mock('@/lib/notifications/claim', () => ({
  claimNotification: async (_a: unknown, i: { key: string }) => (claimed.has(i.key) ? false : (claimed.add(i.key), true)),
}))
vi.mock('@/lib/ops/with-heartbeat', () => ({ withHeartbeat: (_j: string, h: (r: Request) => Promise<Response>) => h }))

type Row = Record<string, unknown>
let db: Record<string, Row[]>
const tournamentFilters: [string, unknown][] = []

function from(table: string) {
  const filters: ((r: Row) => boolean)[] = []
  let patch: Row | null = null
  const q: Record<string, unknown> = {}
  const note = (c: string, v: unknown) => table === 'tournaments' && tournamentFilters.push([c, v])
  q.select = () => q
  q.eq = (c: string, v: unknown) => (note(c, v), filters.push((r) => r[c] === v), q)
  q.in = (c: string, v: unknown[]) => (note(c, v), filters.push((r) => v.includes(r[c])), q)
  q.gt = (c: string, v: string) => (note(c, v), filters.push((r) => String(r[c]) > v), q)
  q.lte = (c: string, v: string) => (note(c, v), filters.push((r) => String(r[c]) <= v), q)
  q.is = (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), q)
  q.limit = () => q
  q.update = (p: Row) => ((patch = p), q)
  q.then = (resolve: (v: unknown) => void) => {
    const hit = (db[table] ?? []).filter((r) => filters.every((f) => f(r)))
    if (patch) hit.forEach((r) => Object.assign(r, patch))
    resolve({ data: hit, error: null })
  }
  return q
}
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from, rpc: (...a: unknown[]) => rpc(...a) }) }))

import { POST } from './route'

const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()
const run = async () =>
  (await POST(new Request('http://x', { method: 'POST', headers: { authorization: 'Bearer s3cret' } }))).json()

const cup = (over: Row = {}): Row => ({
  id: 't1', title: 'Cup', slug: 'cup', requires_confirmation: true, entry_unit: 'solo', status: 'registration_closed', invitation_only: false,
  tournament_start: at(60), ...over,
})
const entry = (over: Row = {}): Row => ({
  id: 'r1', tournament_id: 't1', player_id: 'p1', status: 'active', payment_status: 'paid',
  confirm_requested_at: null, confirmed_at: null, ...over,
})

beforeEach(() => {
  process.env.CRON_SECRET = 's3cret'
  notifyBoth.mockClear()
  claimed.clear()
  rpc.mockReset()
  rpc.mockResolvedValue({ data: { status: 'released', naira: 500, coins: 0 }, error: null })
  tournamentFilters.length = 0
  db = { tournaments: [cup()], tournament_registrations: [entry()] }
})

describe('confirm-to-play cron', () => {
  it('rejects a wrong secret', async () => {
    expect((await POST(new Request('http://x', { method: 'POST' }))).status).toBe(401)
  })

  it('only looks at solo cups that ask for confirmation and start within 72 hours', async () => {
    db.tournaments = [cup({ requires_confirmation: false }), cup({ entry_unit: 'squad' }), cup({ tournament_start: at(100) }), cup({ tournament_start: at(-1) }), cup({ status: 'active' })]
    expect(await run()).toEqual({ asked: 0, reminded: 0, released: 0, needsAdmin: 0, offered: 0 })
    expect(notifyBoth).not.toHaveBeenCalled()
  })

  it('asks once', async () => {
    expect(await run()).toMatchObject({ asked: 1 })
    expect(db.tournament_registrations[0].confirm_requested_at).toBeTruthy()
    expect(notifyBoth.mock.calls[0]?.[1]).toMatchObject({ type: 'confirm_to_play', tournament: 'Cup' })
    expect(await run()).toMatchObject({ asked: 0 })
    expect(notifyBoth).toHaveBeenCalledTimes(1)
  })

  it('reminds once inside 36 hours', async () => {
    db.tournaments = [cup({ tournament_start: at(30) })]
    db.tournament_registrations = [entry({ confirm_requested_at: at(-20) })]
    expect(await run()).toMatchObject({ reminded: 1 })
    expect(await run()).toMatchObject({ reminded: 0 })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('releases inside 24 hours and says so', async () => {
    db.tournaments = [cup({ tournament_start: at(20) })]
    db.tournament_registrations = [entry({ confirm_requested_at: at(-40) })]
    expect(await run()).toMatchObject({ released: 1 })
    expect(rpc).toHaveBeenCalledWith('release_unconfirmed_registration', { p_reg: 'r1' })
    expect(notifyBoth.mock.calls[0]?.[1]).toEqual({ type: 'spot_released', tournament: 'Cup' })
  })

  it('gives at least 12 hours to answer before releasing', async () => {
    db.tournaments = [cup({ tournament_start: at(20) })]
    db.tournament_registrations = [entry({ confirm_requested_at: at(-1) })]
    expect(await run()).toMatchObject({ released: 0 })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('leaves a confirmed or removed entrant alone, and counts one it cannot refund', async () => {
    db.tournaments = [cup({ tournament_start: at(20) })]
    db.tournament_registrations = [entry({ confirmed_at: at(-1) }), entry({ id: 'r2', status: 'removed' })]
    expect(await run()).toMatchObject({ released: 0 })
    expect(rpc).not.toHaveBeenCalled()
    db.tournament_registrations = [entry({ confirm_requested_at: at(-40) })]
    rpc.mockResolvedValue({ data: { status: 'needs_admin' }, error: null })
    expect(await run()).toMatchObject({ released: 0, needsAdmin: 1 })
    expect(notifyBoth).not.toHaveBeenCalled()
  })
})
