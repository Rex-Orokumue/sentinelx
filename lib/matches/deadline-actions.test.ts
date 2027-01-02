import { describe, it, expect, vi, beforeEach } from 'vitest'

const MATCH = '11111111-1111-4111-8111-111111111111'
const state = { match: null as Record<string, unknown> | null, updated: [] as unknown[], logged: [] as Record<string, unknown>[] }

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/admin/auth', () => ({ requireStaff: async () => ({ userId: 'staff-1' }) }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) =>
      table === 'matches'
        ? {
            select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.match }) }) }),
            update: (row: unknown) => (state.updated.push(row), { eq: async () => ({ error: null }) }),
          }
        : { insert: async (row: Record<string, unknown>) => (state.logged.push(row), { error: null }) },
  }),
}))

import { staffSetPlayBy } from './deadline-actions'

const form = (values: Record<string, string>) => {
  const fd = new FormData()
  for (const [k, v] of Object.entries(values)) fd.set(k, v)
  return fd
}

beforeEach(() => {
  state.match = { status: 'scheduled', scheduled_at: '2027-03-04T23:00:00.000Z', agreed_at: null }
  state.updated = []
  state.logged = []
})

describe('staffSetPlayBy', () => {
  it('stores the WAT time, clears the old alert and records why', async () => {
    const r = await staffSetPlayBy(undefined, form({ matchId: MATCH, playBy: '2027-03-09T23:00', note: 'Both asked for more time' }))
    expect(r).toEqual({ success: true })
    expect(state.updated[0]).toEqual({ play_by: '2027-03-09T22:00:00.000Z', noshow_flagged_at: null })
    expect(state.logged[0]).toMatchObject({ match_id: MATCH, actor_id: 'staff-1' })
    expect(String(state.logged[0].note)).toContain('Both asked for more time')
  })

  it('needs a note, an open match and a deadline after the match day', async () => {
    expect((await staffSetPlayBy(undefined, form({ matchId: MATCH, playBy: '2027-03-09T23:00', note: ' ' })))?.error).toMatch(/note/i)
    expect((await staffSetPlayBy(undefined, form({ matchId: MATCH, playBy: '2027-03-01T10:00', note: 'x' })))?.error).toMatch(/after/i)
    state.match = { status: 'completed', scheduled_at: null, agreed_at: null }
    expect((await staffSetPlayBy(undefined, form({ matchId: MATCH, playBy: '2027-03-09T23:00', note: 'x' })))?.error).toMatch(/open/i)
    expect(state.updated).toEqual([])
  })
})
