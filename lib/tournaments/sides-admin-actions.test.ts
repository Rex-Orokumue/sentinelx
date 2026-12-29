import { describe, it, expect, vi, beforeEach } from 'vitest'
import { assignSides, setEntrantSide } from './sides-admin-actions'
import { requireStaff } from '@/lib/admin/auth'
import { createAdminClient } from '@/lib/supabase/admin'

vi.mock('@/lib/admin/auth', () => ({ requireStaff: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

type Filters = Record<string, unknown>

// Records every filter so a test can prove a write stayed inside this
// tournament's active registrations.
function fakeAdmin(tournament: { format: string; status: string } | null) {
  const writes: { patch: Record<string, unknown>; filters: Filters }[] = []
  const regs = [
    { id: 'r1', player_id: 'p1' },
    { id: 'r2', player_id: 'p2' },
  ]
  const profiles = [
    { id: 'p1', username: 'Ada' },
    { id: 'p2', username: 'Bola' },
  ]
  const chain = (result: () => unknown, filters: Filters) => {
    const q = {
      eq: (c: string, v: unknown) => ((filters[c] = v), q),
      in: (c: string, v: unknown) => ((filters[c] = v), q),
      select: () => q,
      maybeSingle: async () => ({ data: tournament, error: null }),
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(result()).then(resolve),
    }
    return q
  }
  const admin = {
    from(table: string) {
      if (table === 'tournaments') return { select: () => chain(() => ({ data: null }), {}) }
      if (table === 'profiles') return { select: () => chain(() => ({ data: profiles, error: null }), {}) }
      if (table === 'tournament_registrations')
        return {
          select: () => chain(() => ({ data: regs, error: null }), {}),
          update: (patch: Record<string, unknown>) => {
            const filters: Filters = {}
            writes.push({ patch, filters })
            return chain(() => ({ data: [{ id: 'r1' }], error: null }), filters)
          },
        }
      throw new Error(`unexpected table ${table}`)
    },
  }
  vi.mocked(createAdminClient).mockReturnValue(admin as never)
  return writes
}

function fd(obj: Record<string, string>) {
  const f = new FormData()
  for (const [k, v] of Object.entries(obj)) f.set(k, v)
  return f
}

const lists = { tournamentId: 't1', sideA: 'ada\nghost', sideB: 'Bola' }
const open = { format: 'intergroup', status: 'registration_open' }

beforeEach(() => {
  vi.mocked(requireStaff).mockReset()
  vi.mocked(requireStaff).mockResolvedValue({ userId: 'staff' } as never)
})

describe('assignSides', () => {
  it('writes nothing for someone who is not staff', async () => {
    const writes = fakeAdmin(open)
    vi.mocked(requireStaff).mockRejectedValue(new Error('NEXT_REDIRECT'))
    await expect(assignSides(undefined, fd(lists))).rejects.toThrow('NEXT_REDIRECT')
    expect(writes).toEqual([])
  })

  it('refuses a tournament of another format', async () => {
    const writes = fakeAdmin({ format: 'round_robin', status: 'registration_open' })
    expect((await assignSides(undefined, fd(lists)))?.error).toBe('Sides only apply to intergroup cups.')
    expect(writes).toEqual([])
  })

  it.each(['draft', 'active', 'completed', 'cancelled'])('refuses a %s tournament', async (status) => {
    const writes = fakeAdmin({ format: 'intergroup', status })
    expect((await assignSides(undefined, fd(lists)))?.error).toBe(
      'Sides can only be changed before the bracket is published.',
    )
    expect(writes).toEqual([])
  })

  it.each(['registration_open', 'registration_closed'])(
    'sets sides on active registrations of this tournament while %s',
    async (status) => {
      const writes = fakeAdmin({ format: 'intergroup', status })
      const result = await assignSides(undefined, fd(lists))
      expect(result).toEqual({ success: true, assigned: 2, unmatched: ['ghost'] })
      expect(writes).toEqual([
        { patch: { side: 'a' }, filters: { tournament_id: 't1', status: 'active', id: ['r1'] } },
        { patch: { side: 'b' }, filters: { tournament_id: 't1', status: 'active', id: ['r2'] } },
      ])
    },
  )

  it('writes nothing when a name is on both lists', async () => {
    const writes = fakeAdmin(open)
    const result = await assignSides(undefined, fd({ tournamentId: 't1', sideA: 'ada', sideB: 'Ada' }))
    expect(result?.error).toContain('both lists')
    expect(writes).toEqual([])
  })
})

describe('setEntrantSide', () => {
  it.each([
    ['b', 'b'],
    ['', null],
  ])('sets "%s" on one active registration of this tournament', async (value, stored) => {
    const writes = fakeAdmin(open)
    const result = await setEntrantSide(undefined, fd({ tournamentId: 't1', registrationId: 'r1', side: value }))
    expect(result).toEqual({ success: true })
    expect(writes).toEqual([
      { patch: { side: stored }, filters: { id: 'r1', tournament_id: 't1', status: 'active' } },
    ])
  })

  it('refuses any other side value', async () => {
    const writes = fakeAdmin(open)
    const result = await setEntrantSide(undefined, fd({ tournamentId: 't1', registrationId: 'r1', side: 'c' }))
    expect(result?.error).toBe('Choose side A, side B or none.')
    expect(writes).toEqual([])
  })

  it('refuses once the bracket is published', async () => {
    const writes = fakeAdmin({ format: 'intergroup', status: 'active' })
    const result = await setEntrantSide(undefined, fd({ tournamentId: 't1', registrationId: 'r1', side: 'a' }))
    expect(result?.error).toBeTruthy()
    expect(writes).toEqual([])
  })
})
