import { describe, it, expect, vi, beforeEach } from 'vitest'
import { closeRegistration, generateBracket, publishBracket } from './bracket-admin-actions'
import { createAdminClient } from '@/lib/supabase/admin'

vi.mock('@/lib/admin/auth', () => ({
  requireStaff: vi.fn().mockResolvedValue({ userId: 'staff' }),
  requireAdmin: vi.fn().mockResolvedValue({ userId: 'staff' }),
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/notifications/fixture-created', () => ({ notifyNewFixtures: vi.fn() }))
vi.mock('@/lib/notifications/send', () => ({ notifyBoth: vi.fn() }))

type Row = Record<string, unknown>

// A small in-memory database: enough of the query builder for generate().
function fakeDb(tables: Record<string, Row[]>) {
  let nextId = 0
  const from = (table: string) => {
    const rows = () => (tables[table] ??= [])
    const filters: ((r: Row) => boolean)[] = []
    let op: 'select' | 'insert' | 'update' | 'delete' = 'select'
    let payload: Row[] = []
    let counting = false
    const run = () => {
      if (op === 'insert') {
        const added = payload.map((r) => ({ id: `${table}-${++nextId}`, ...r }))
        rows().push(...added)
        return { data: added, error: null }
      }
      const hit = rows().filter((r) => filters.every((f) => f(r)))
      if (op === 'update') hit.forEach((r) => Object.assign(r, payload[0]))
      if (op === 'delete') tables[table] = rows().filter((r) => !hit.includes(r))
      return { data: hit, count: counting ? hit.length : null, error: null }
    }
    const q = {
      select: (_cols?: string, opts?: { count?: string }) => ((counting = !!opts?.count), q),
      insert: (r: Row | Row[]) => ((op = 'insert'), (payload = Array.isArray(r) ? r : [r]), q),
      update: (r: Row) => ((op = 'update'), (payload = [r]), q),
      delete: () => ((op = 'delete'), q),
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
      in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q),
      maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
      single: async () => ({ data: run().data[0] ?? null, error: null }),
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(run()).then(resolve),
    }
    return q
  }
  vi.mocked(createAdminClient).mockReturnValue({ from } as never)
  return tables
}

const ids = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i}`)

function cup(opts: { a?: number; b?: number; unassigned?: number; entryUnit?: string; status?: string; format?: string }) {
  const entrants = [
    ...ids('a', opts.a ?? 10).map((id) => ({ id, side: 'a' as string | null })),
    ...ids('b', opts.b ?? 10).map((id) => ({ id, side: 'b' as string | null })),
    ...ids('u', opts.unassigned ?? 0).map((id) => ({ id, side: null })),
  ]
  return fakeDb({
    tournaments: [
      {
        id: 't1',
        slug: 'cup',
        title: 'Cup',
        status: opts.status ?? 'registration_open',
        format: opts.format ?? 'intergroup',
        competition_format: 'head_to_head',
        entry_unit: opts.entryUnit ?? 'solo',
        round_start_date: null,
        round_gap_days: 1,
      },
    ],
    tournament_registrations: entrants.map((e) => ({
      id: `reg-${e.id}`,
      tournament_id: 't1',
      player_id: e.id,
      side: e.side,
      payment_status: 'paid',
      status: 'active',
    })),
    profiles: entrants.map((e) => ({ id: e.id, username: `user_${e.id}`, sx_score: 700 })),
    groups: [],
    group_memberships: [],
    matches: [],
  })
}

function fd(extra: Record<string, string> = {}) {
  const f = new FormData()
  for (const [k, v] of Object.entries({ id: 't1', roundStartDate: '2027-01-05', roundGapDays: '1', ...extra })) f.set(k, v)
  return f
}

const sideOfPlayer = (id: unknown) => String(id)[0]
// 2027-01-05 00:00 in Lagos (UTC+1), plus a number of days.
const lagosDay = (n: number) => new Date(Date.UTC(2027, 0, 4 + n, 23)).toISOString()

beforeEach(() => vi.mocked(createAdminClient).mockReset())

describe('generating an intergroup cup', () => {
  it('creates one general table with every entrant and the 100 cross-side matches', async () => {
    const db = cup({})
    expect(await closeRegistration(undefined, fd())).toEqual({ success: true })

    expect(db.groups.map((g) => g.name)).toEqual(['General League Table'])
    expect(db.group_memberships).toHaveLength(20)
    expect(new Set(db.group_memberships.map((m) => m.player_id)).size).toBe(20)
    expect(db.matches).toHaveLength(100)
    expect(new Set(db.matches.map((m) => `${m.player_a_id}-${m.player_b_id}`)).size).toBe(100)
    for (const m of db.matches) {
      expect([sideOfPlayer(m.player_a_id), sideOfPlayer(m.player_b_id)]).toEqual(['a', 'b'])
      expect(m).toMatchObject({ round: 'group', status: 'scheduled', group_id: db.groups[0].id, is_full_day: true })
    }
  })

  it('dates each matchday a day after the last, with no player twice in a day', async () => {
    const db = cup({})
    await closeRegistration(undefined, fd())
    for (let day = 0; day < 10; day++) {
      const todays = db.matches.filter((m) => m.scheduled_at === lagosDay(day))
      expect(todays).toHaveLength(10)
      expect(new Set(todays.flatMap((m) => [m.player_a_id, m.player_b_id])).size).toBe(20)
    }
  })

  it('uses the days-between-rounds setting between matchdays', async () => {
    const db = cup({ a: 2, b: 2 })
    await closeRegistration(undefined, fd({ roundGapDays: '3' }))
    expect(Array.from(new Set(db.matches.map((m) => m.scheduled_at))).sort()).toEqual([lagosDay(0), lagosDay(3)])
  })

  it('leaves matches undated when no start date is set', async () => {
    const db = cup({ a: 2, b: 2 })
    await closeRegistration(undefined, fd({ roundStartDate: '' }))
    expect(db.matches).toHaveLength(4)
    expect(db.matches.every((m) => m.scheduled_at === undefined)).toBe(true)
  })

  it('replaces the previous bracket when re-rolled', async () => {
    const db = cup({ status: 'registration_closed' })
    await generateBracket(undefined, fd())
    await generateBracket(undefined, fd())
    expect(db.matches).toHaveLength(100)
    expect(db.groups).toHaveLength(1)
  })

  it('stays open and names who has no side', async () => {
    const db = cup({ unassigned: 2 })
    const result = await closeRegistration(undefined, fd())
    expect(result?.error).toBe('Assign a side to: user_u0, user_u1.')
    expect(db.tournaments[0].status).toBe('registration_open')
    expect(db.matches).toEqual([])
  })

  it('refuses a cup with one side empty', async () => {
    const db = cup({ b: 0 })
    expect((await closeRegistration(undefined, fd()))?.error).toBe('Both sides need at least one player.')
    expect(db.tournaments[0].status).toBe('registration_open')
  })

  it('refuses squad entry before touching any squad', async () => {
    const db = cup({ entryUnit: 'squad' })
    expect((await closeRegistration(undefined, fd()))?.error).toBe('Intergroup cups are for solo players only.')
    expect(db.tournaments[0].status).toBe('registration_open')
  })

  it('keeps the existing bracket when a re-roll is refused', async () => {
    const db = cup({ status: 'registration_closed' })
    await generateBracket(undefined, fd())
    db.tournament_registrations[0].side = null
    expect((await generateBracket(undefined, fd()))?.error).toContain('Assign a side to')
    expect(db.matches).toHaveLength(100)
  })
})

describe('publishing an intergroup cup', () => {
  async function generated() {
    const db = cup({ a: 3, b: 3, status: 'registration_closed' })
    await generateBracket(undefined, fd())
    return db
  }
  const stale = 'Sides or entrants changed since the draw. Re-roll the draw before publishing.'

  it('publishes a draw that matches the sides', async () => {
    const db = await generated()
    expect(await publishBracket(undefined, fd())).toEqual({ success: true })
    expect(db.tournaments[0].status).toBe('active')
  })

  it('refuses after a player changes side', async () => {
    const db = await generated()
    db.tournament_registrations[0].side = 'b'
    expect((await publishBracket(undefined, fd()))?.error).toBe(stale)
    expect(db.tournaments[0].status).toBe('registration_closed')
  })

  it('refuses after an entrant is removed', async () => {
    const db = await generated()
    db.tournament_registrations[0].status = 'removed'
    expect((await publishBracket(undefined, fd()))?.error).toBe(stale)
  })

  it('refuses after an entrant is added', async () => {
    const db = await generated()
    db.tournament_registrations.push({
      id: 'reg-late',
      tournament_id: 't1',
      player_id: 'a9',
      side: 'a',
      payment_status: 'paid',
      status: 'active',
    })
    expect((await publishBracket(undefined, fd()))?.error).toBe(stale)
  })
})
