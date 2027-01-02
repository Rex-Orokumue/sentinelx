import { describe, it, expect, vi, beforeEach } from 'vitest'

const state = { userId: null as string | null }
const report = vi.fn(async () => ({ ok: true, existing: false }))
const respond = vi.fn(async () => ({ ok: false, code: 'no_report' }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: () => ({ auth: { getUser: async () => ({ data: { user: state.userId ? { id: state.userId } : null } }) } }),
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('./report-noshow-service', () => ({
  performReportNoShow: (...a: unknown[]) => report(...(a as [])),
  performRespondToReport: (...a: unknown[]) => respond(...(a as [])),
}))

import { reportNoShow, respondToNoShowReport } from './report-noshow-actions'

const form = (matchId: string) => {
  const fd = new FormData()
  fd.set('matchId', matchId)
  return fd
}
const MATCH = '11111111-1111-4111-8111-111111111111'

beforeEach(() => {
  state.userId = null
  report.mockClear()
  respond.mockClear()
})

describe('no-show actions', () => {
  it('rejects a signed-out caller without touching the match', async () => {
    expect(await reportNoShow(undefined, form(MATCH))).toEqual({ errorCode: 'login_required' })
    expect(await respondToNoShowReport(undefined, form(MATCH))).toEqual({ errorCode: 'login_required' })
    expect(report).not.toHaveBeenCalled()
    expect(respond).not.toHaveBeenCalled()
  })

  it('passes the signed-in id to the service and returns its refusal', async () => {
    state.userId = 'pa'
    expect(await reportNoShow(undefined, form(MATCH))).toEqual({ success: true })
    expect(report).toHaveBeenCalledWith({ admin: {}, userId: 'pa' }, MATCH)
    expect(await respondToNoShowReport(undefined, form(MATCH))).toEqual({ errorCode: 'no_report' })
  })
})
