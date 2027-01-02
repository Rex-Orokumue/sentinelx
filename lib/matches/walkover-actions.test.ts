import { describe, it, expect, vi, beforeEach } from 'vitest'

const declare = vi.fn(async () => ({ success: true }))
const markBoth = vi.fn(async () => ({ success: true }))
const state = { evidence: null as unknown, staff: true }

vi.mock('@/lib/admin/auth', () => ({
  requireStaff: async () => {
    if (!state.staff) throw new Error('redirect')
    return { userId: 'staff-1' }
  },
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('./noshow-actions', () => ({
  declareNoShowWinner: (...a: unknown[]) => declare(...(a as [])),
  markBothNoShow: (...a: unknown[]) => markBoth(...(a as [])),
}))
vi.mock('./walkover-sweep', () => ({
  walkoverEvidence: async () => new Map(state.evidence ? [['m1', state.evidence]] : []),
}))

import { confirmWalkoverProposal } from './walkover-actions'

const row = { walkover_proposed_side: 'b', walkover_proposed_reason: 'sole_check_in', player_a_id: 'pa', player_b_id: 'pb', team_a_id: null, team_b_id: null }
const evidence = (side: string, reason: string, over = {}) => ({
  proposal: { side, reason }, nameA: 'Ada', nameB: 'Bayo',
  row: { ...row, walkover_proposed_side: side, walkover_proposed_reason: reason, ...over },
})
const form = () => {
  const fd = new FormData()
  fd.set('id', 'm1')
  return fd
}
const sent = (fn: typeof declare) => Object.fromEntries((fn.mock.calls[0] as unknown as [unknown, FormData])[1].entries())

beforeEach(() => {
  declare.mockClear()
  markBoth.mockClear()
  state.staff = true
  state.evidence = evidence('b', 'sole_check_in')
})

describe('confirmWalkoverProposal', () => {
  it('declares the proposed winner through the existing action', async () => {
    expect(await confirmWalkoverProposal(undefined, form())).toEqual({ success: true })
    expect(declare).toHaveBeenCalledTimes(1)
    expect(sent(declare)).toMatchObject({ id: 'm1', winnerId: 'pb' })
    expect(String(sent(declare).reason)).toContain('Bayo checked in')
    expect(markBoth).not.toHaveBeenCalled()
  })

  it('marks both no-show when nobody turned up', async () => {
    state.evidence = evidence('none', 'no_check_ins')
    await confirmWalkoverProposal(undefined, form())
    expect(markBoth).toHaveBeenCalledTimes(1)
    expect(declare).not.toHaveBeenCalled()
  })

  it('offers no one-tap when both turned up', async () => {
    state.evidence = evidence('none', 'both_present_no_result')
    expect((await confirmWalkoverProposal(undefined, form()))?.error).toMatch(/both/i)
    expect(declare).not.toHaveBeenCalled()
    expect(markBoth).not.toHaveBeenCalled()
  })

  it('refuses when the evidence no longer matches what was proposed', async () => {
    state.evidence = evidence('b', 'sole_check_in', { walkover_proposed_side: 'a' })
    expect((await confirmWalkoverProposal(undefined, form()))?.error).toMatch(/changed/i)
    state.evidence = null
    expect((await confirmWalkoverProposal(undefined, form()))?.error).toBeTruthy()
    expect(declare).not.toHaveBeenCalled()
  })

  it('is staff only', async () => {
    state.staff = false
    await expect(confirmWalkoverProposal(undefined, form())).rejects.toThrow()
    expect(declare).not.toHaveBeenCalled()
  })
})
