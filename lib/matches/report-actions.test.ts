import { describe, it, expect, vi, beforeEach } from 'vitest'

const MATCH = '11111111-1111-4111-8111-111111111111'
const REPORT = '22222222-2222-4222-8222-222222222222'

const state = {
  user: { id: 'p1' } as { id: string } | null,
  match: null as Record<string, unknown> | null,
  insertError: null as { code: string } | null,
  inserted: [] as unknown[],
  updated: [] as unknown[],
}
const blockPlayer = vi.fn(async () => ({ ok: true }))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/messages/service', () => ({ blockPlayer: (...a: unknown[]) => blockPlayer(...(a as [])) }))
vi.mock('@/lib/admin/auth', () => ({ requireStaff: async () => ({ userId: 'staff-1' }) }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) } }),
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table === 'matches') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.match }) }) }) }
      if (table === 'squad_members') return { select: () => ({ in: () => ({ eq: async () => ({ data: [] }) }) }) }
      return {
        insert: async (row: unknown) => {
          state.inserted.push(row)
          return { error: state.insertError }
        },
        update: (row: unknown) => {
          state.updated.push(row)
          return { eq: () => ({ is: () => ({ select: async () => ({ data: [{ match_id: MATCH }], error: null }) }) }) }
        },
      }
    },
  }),
}))

import { reportOpponent, blockOpponent, resolveMatchReport } from './report-actions'

const form = (values: Record<string, string>) => {
  const fd = new FormData()
  for (const [k, v] of Object.entries(values)) fd.set(k, v)
  return fd
}

beforeEach(() => {
  state.user = { id: 'p1' }
  state.match = { player_a_id: 'p1', player_b_id: 'p2', team_a_id: null, team_b_id: null, team_a: null, team_b: null }
  state.insertError = null
  state.inserted = []
  state.updated = []
  blockPlayer.mockClear()
})

describe('reportOpponent', () => {
  it('records the opponent, reason and note', async () => {
    const r = await reportOpponent(undefined, form({ matchId: MATCH, reasonCode: 'spam', note: ' hi ' }))
    expect(r).toEqual({ success: true })
    expect(state.inserted).toEqual([{ match_id: MATCH, reporter_id: 'p1', reported_id: 'p2', reason_code: 'spam', note: 'hi' }])
  })

  it('needs a signed-in participant and a known reason', async () => {
    state.user = null
    expect(await reportOpponent(undefined, form({ matchId: MATCH, reasonCode: 'spam' }))).toEqual({ errorCode: 'login_required' })
    state.user = { id: 'stranger' }
    expect(await reportOpponent(undefined, form({ matchId: MATCH, reasonCode: 'spam' }))).toEqual({ errorCode: 'not_participant' })
    state.user = { id: 'p1' }
    expect(await reportOpponent(undefined, form({ matchId: MATCH, reasonCode: 'rude' }))).toEqual({ errorCode: 'bad_reason' })
    expect(state.inserted).toEqual([])
  })

  it('says so when this match already has an open report from me', async () => {
    state.insertError = { code: '23505' }
    expect(await reportOpponent(undefined, form({ matchId: MATCH, reasonCode: 'other' }))).toEqual({ errorCode: 'already_reported' })
  })
})

describe('blockOpponent', () => {
  it('blocks the other side, never a player named by the caller', async () => {
    state.user = { id: 'p2' }
    expect(await blockOpponent(undefined, form({ matchId: MATCH, otherId: 'p9' }))).toEqual({ success: true })
    expect(blockPlayer).toHaveBeenCalledWith(expect.objectContaining({ userId: 'p2' }), 'p1')
  })

  it('refuses a non-participant', async () => {
    state.user = { id: 'stranger' }
    expect(await blockOpponent(undefined, form({ matchId: MATCH }))).toEqual({ errorCode: 'not_participant' })
    expect(blockPlayer).not.toHaveBeenCalled()
  })
})

describe('resolveMatchReport', () => {
  it('stamps who resolved it and why', async () => {
    expect(await resolveMatchReport(undefined, form({ reportId: REPORT, note: 'Warned the player' }))).toEqual({ success: true })
    expect(state.updated[0]).toMatchObject({ resolved_by: 'staff-1', resolution_note: 'Warned the player' })
  })

  it('requires a note', async () => {
    expect(await resolveMatchReport(undefined, form({ reportId: REPORT, note: '  ' }))).toEqual({ error: 'Add a note saying what you did.' })
    expect(state.updated).toEqual([])
  })
})
