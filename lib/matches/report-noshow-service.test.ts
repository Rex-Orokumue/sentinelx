import { describe, it, expect, vi, beforeEach } from 'vitest'

const notifyBoth = vi.fn()
const claimed = new Set<string>()
vi.mock('@/lib/notifications/send', () => ({ notifyBoth: (...a: unknown[]) => notifyBoth(...a) }))
vi.mock('@/lib/notifications/claim', () => ({
  claimNotification: async (_a: unknown, i: { key: string }) => (claimed.has(i.key) ? false : (claimed.add(i.key), true)),
}))
vi.mock('@/lib/admin/staff', () => ({ getStaffIds: async () => ['staff-1'] }))
vi.mock('@/lib/seo/site', () => ({ SITE_URL: 'https://x.test' }))

import { performReportNoShow, performRespondToReport, loadNoShowState } from './report-noshow-service'

type Row = Record<string, unknown>
let db: Record<string, Row[]>

function from(table: string) {
  const filters: [string, string, unknown][] = []
  const q: Record<string, unknown> = {}
  const match = (r: Row) =>
    filters.every(([op, col, v]) => (op === 'eq' ? r[col] === v : op === 'is' ? (r[col] ?? null) === v : (v as unknown[]).includes(r[col])))
  const rows = () => (db[table] ?? []).filter(match)
  let patch: Row | null = null
  q.select = () => q
  q.eq = (c: string, v: unknown) => (filters.push(['eq', c, v]), q)
  q.is = (c: string, v: unknown) => (filters.push(['is', c, v]), q)
  q.in = (c: string, v: unknown) => (filters.push(['in', c, v]), q)
  q.maybeSingle = async () => ({ data: rows()[0] ?? null })
  q.update = (row: Row) => ((patch = row), q)
  q.insert = (row: Row) => {
    const dup = (db[table] ?? []).some((r) => r.match_id === row.match_id && r.reporter_id === row.reporter_id)
    if (!dup) (db[table] ??= []).push({ id: `rep${(db[table] ?? []).length + 1}`, ...row })
    return {
      select: () => ({ maybeSingle: async () => (dup ? { data: null, error: { code: '23505' } } : { data: db[table].at(-1), error: null }) }),
    }
  }
  q.then = (resolve: (v: unknown) => void) => {
    const hit = rows()
    if (patch) hit.forEach((r) => Object.assign(r, patch))
    resolve({ data: hit, error: null })
  }
  return q
}
const admin = { from } as never

const HOUR = 3_600_000
const at = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString()

beforeEach(() => {
  notifyBoth.mockClear()
  claimed.clear()
  db = {
    matches: [
      {
        id: 'm1', status: 'scheduled', agreed_at: at(-1), play_by: at(30), scheduled_at: at(-40),
        player_a_id: 'pa', player_b_id: 'pb', team_a_id: null, team_b_id: null,
        team_a: null, team_b: null, tournament: { title: 'Cup' },
      },
    ],
    match_check_ins: [{ match_id: 'm1', player_id: 'pa', checked_in_at: at(-1) }],
    match_noshow_reports: [],
  }
})

describe('performReportNoShow', () => {
  it('stores the report with the check-ins and tells the other side and staff once', async () => {
    expect(await performReportNoShow({ admin, userId: 'pa' }, 'm1')).toEqual({ ok: true, existing: false })
    expect(db.match_noshow_reports[0]).toMatchObject({ match_id: 'm1', reporter_id: 'pa', reported_side: 'b' })
    expect(db.match_noshow_reports[0].check_in_snapshot).toMatchObject([{ playerId: 'pa', side: 'a' }])
    expect(notifyBoth.mock.calls.map((c) => [c[0], (c[1] as { type: string }).type])).toEqual([
      ['pb', 'noshow_reported'],
      ['staff-1', 'noshow_needs_decision'],
    ])
    expect(await performReportNoShow({ admin, userId: 'pa' }, 'm1')).toEqual({ ok: true, existing: true })
    expect(notifyBoth).toHaveBeenCalledTimes(2)
  })

  it('refuses an outsider', async () => {
    expect(await performReportNoShow({ admin, userId: 'zz' }, 'm1')).toEqual({ ok: false, code: 'not_participant' })
  })

  it('refuses without a check-in, when the opponent turned up, or too early', async () => {
    const refused = { ok: false, code: 'not_eligible' }
    expect(await performReportNoShow({ admin, userId: 'pb' }, 'm1')).toEqual(refused)
    db.match_check_ins.push({ match_id: 'm1', player_id: 'pb', checked_in_at: at(0) })
    expect(await performReportNoShow({ admin, userId: 'pa' }, 'm1')).toEqual(refused)
    db.match_check_ins.pop()
    db.matches[0].agreed_at = at(-0.25)
    expect(await performReportNoShow({ admin, userId: 'pa' }, 'm1')).toEqual(refused)
    expect(db.match_noshow_reports).toEqual([])
  })

  it('refuses a finished match', async () => {
    db.matches[0].status = 'completed'
    expect(await performReportNoShow({ admin, userId: 'pa' }, 'm1')).toEqual({ ok: false, code: 'match_closed' })
  })

  it('lets only the captain report in a squad match', async () => {
    Object.assign(db.matches[0], {
      player_a_id: null, player_b_id: null, team_a_id: 'ta', team_b_id: 'tb',
      team_a: { captain_id: 'pa' }, team_b: { captain_id: 'pb' },
    })
    db.squad_members = [
      { squad_id: 'ta', player_id: 'pa' }, { squad_id: 'ta', player_id: 'pa2' }, { squad_id: 'tb', player_id: 'pb' },
    ]
    db.match_check_ins.push({ match_id: 'm1', player_id: 'pa2', checked_in_at: at(-1) })
    expect(await performReportNoShow({ admin, userId: 'pa2' }, 'm1')).toEqual({ ok: false, code: 'not_captain' })
    expect(await performReportNoShow({ admin, userId: 'pa' }, 'm1')).toEqual({ ok: true, existing: false })
    expect(notifyBoth.mock.calls[0]?.[0]).toBe('pb')
  })
})

describe('performRespondToReport', () => {
  beforeEach(async () => {
    await performReportNoShow({ admin, userId: 'pa' }, 'm1')
  })

  it('saves the reported player’s answer once', async () => {
    expect((await loadNoShowState(admin, 'pb', 'm1'))?.reportedMe).toBe('unanswered')
    expect(await performRespondToReport({ admin, userId: 'pb' }, 'm1', '  I was there  ')).toEqual({ ok: true })
    expect(db.match_noshow_reports[0]).toMatchObject({ response_note: 'I was there' })
    expect(db.match_noshow_reports[0].responded_at).toBeTruthy()
    expect((await loadNoShowState(admin, 'pb', 'm1'))?.reportedMe).toBe('answered')
  })

  it('needs text, and a report against your side', async () => {
    expect(await performRespondToReport({ admin, userId: 'pb' }, 'm1', '  ')).toEqual({ ok: false, code: 'empty' })
    expect(await performRespondToReport({ admin, userId: 'pa' }, 'm1', 'x')).toEqual({ ok: false, code: 'no_report' })
  })
})
