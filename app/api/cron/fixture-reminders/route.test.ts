import { beforeEach, describe, expect, it, vi } from 'vitest'

const notify = vi.fn(async (..._a: unknown[]) => {})
const notifyBoth = vi.fn(async (..._a: unknown[]) => {})
let existingKeys = new Set<string>()
let matchRows: unknown[] = []
let proposalRows: unknown[] = []
const claimed = new Set<string>()

// A thenable stand-in for a PostgREST builder: every chained call returns the
// same builder, and awaiting it yields the rows (or, for the dedupe lookup, the
// row whose key was filtered on).
function builder(table: string) {
  let key: string | null = null
  const b: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'not', 'in', 'gt', 'lte']) {
    b[m] = (...args: unknown[]) => {
      if (table === 'notifications' && m === 'eq' && args[0] === 'dedupe_key') key = args[1] as string
      return b
    }
  }
  b.maybeSingle = async () => ({ data: key && existingKeys.has(key) ? { id: 'n1' } : null })
  b.then = (resolve: (v: unknown) => void) =>
    resolve({ data: table === 'matches' ? matchRows : table === 'match_time_proposals' ? proposalRows : [] })
  return b
}

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: (t: string) => builder(t) }) }))
vi.mock('@/lib/notifications/notify', () => ({ notify: (...a: unknown[]) => notify(...a) }))
vi.mock('@/lib/notifications/send', () => ({ notifyBoth: (...a: unknown[]) => notifyBoth(...a) }))
vi.mock('@/lib/tournaments/squad-roster', () => ({ matchRosters: vi.fn() }))
vi.mock('@/lib/notifications/claim', () => ({
  claimNotification: async (_a: unknown, i: { key: string }) => {
    if (claimed.has(i.key)) return false
    claimed.add(i.key)
    return true
  },
}))

import { POST } from './route'

function soonMatch() {
  return {
    id: 'm1',
    scheduled_at: new Date(Date.now() + 30 * 60_000).toISOString(),
    player_a_id: 'pa',
    player_b_id: 'pb',
    team_a_id: null,
    team_b_id: null,
    player_a: { display_name: 'A', username: 'a' },
    player_b: { display_name: 'B', username: 'b' },
    team_a: null,
    team_b: null,
    tournament: { title: 'Cup' },
  }
}

const authed = () =>
  new Request('http://x/api/cron/fixture-reminders', { method: 'POST', headers: { authorization: 'Bearer s3cret' } })

describe('fixture-reminders cron', () => {
  beforeEach(() => {
    process.env.CRON_SECRET = 's3cret'
    notify.mockClear()
    notifyBoth.mockClear()
    existingKeys = new Set()
    matchRows = [soonMatch()]
    proposalRows = []
    claimed.clear()
  })

  it('reminds both players on the first run', async () => {
    const res = await POST(authed())
    expect(await res.json()).toEqual({ reminded: 2 })
    expect(notifyBoth).toHaveBeenCalledTimes(2)
  })

  it('does not re-send the bell or push for a player already reminded on an earlier run', async () => {
    existingKeys = new Set(['reminder:m1:pa', 'reminder:m1:pb'])
    const res = await POST(authed())
    expect(await res.json()).toEqual({ reminded: 0 })
    expect(notifyBoth).not.toHaveBeenCalled()
    expect(notify).not.toHaveBeenCalled()
  })

  it('still reminds a player who was not reminded yet', async () => {
    existingKeys = new Set(['reminder:m1:pa'])
    await POST(authed())
    expect(notifyBoth).toHaveBeenCalledTimes(1)
    expect(notifyBoth.mock.calls[0]?.[0]).toBe('pb')
  })
})

const inMinutes = (n: number) => new Date(Date.now() + n * 60_000).toISOString()

// An agreed match whose match day began hours ago, as full-day fixtures do.
function agreedMatch(minutesAway: number) {
  return { ...soonMatch(), scheduled_at: inMinutes(-600), agreed_at: inMinutes(minutesAway) }
}

describe('fixture-reminders with an agreed time', () => {
  beforeEach(() => {
    process.env.CRON_SECRET = 's3cret'
    notify.mockClear()
    notifyBoth.mockClear()
    existingKeys = new Set()
    claimed.clear()
    proposalRows = []
  })

  it('sends the hour-ahead reminder, with WhatsApp, once per player', async () => {
    matchRows = [agreedMatch(50)]
    expect(await (await POST(authed())).json()).toEqual({ reminded: 2 })
    expect(notify).toHaveBeenCalledTimes(2)
    const key = (notify.mock.calls[0]?.[0] as { dedupeKey: string }).dedupeKey
    expect(key).toBe(`reminder60:m1:pa:${(matchRows[0] as { agreed_at: string }).agreed_at}`)
    expect(notifyBoth.mock.calls[0]?.[1]).toMatchObject({ type: 'match_reminder_at', opponent: 'B' })
  })

  it('does not repeat the hour-ahead reminder', async () => {
    const m = agreedMatch(50)
    matchRows = [m]
    existingKeys = new Set([`reminder60:m1:pa:${m.agreed_at}`, `reminder60:m1:pb:${m.agreed_at}`])
    expect(await (await POST(authed())).json()).toEqual({ reminded: 0 })
    expect(notifyBoth).not.toHaveBeenCalled()
  })

  it('sends the last reminder without WhatsApp, once', async () => {
    matchRows = [agreedMatch(14)]
    expect(await (await POST(authed())).json()).toEqual({ reminded: 2 })
    expect(await (await POST(authed())).json()).toEqual({ reminded: 0 })
    expect(notify).not.toHaveBeenCalled()
    expect(notifyBoth).toHaveBeenCalledTimes(2)
  })

  it('says nothing more than 65 minutes ahead or after kick-off', async () => {
    matchRows = [agreedMatch(70), agreedMatch(-1)]
    expect(await (await POST(authed())).json()).toEqual({ reminded: 0 })
  })

  it('nudges the other side once about an unanswered set', async () => {
    matchRows = []
    const row = {
      id: 'pr1', set_id: 's1', match_id: 'm1', proposer_side: 'a', slot_at: inMinutes(300), created_at: inMinutes(-13 * 60),
      match: { ...soonMatch(), status: 'scheduled' },
    }
    proposalRows = [row, { ...row, id: 'pr2', slot_at: inMinutes(400) }]
    expect(await (await POST(authed())).json()).toEqual({ reminded: 0, nudged: 1 })
    expect(notifyBoth).toHaveBeenCalledTimes(1)
    expect(notifyBoth.mock.calls[0]?.[0]).toBe('pb')
    expect(notifyBoth.mock.calls[0]?.[1]).toEqual({ type: 'match_time_proposed', fromName: 'A', tournament: 'Cup' })
    expect(await (await POST(authed())).json()).toEqual({ reminded: 0 })
  })

  it('does not nudge when the set is young, past its first slot or the match is over', async () => {
    matchRows = []
    const row = {
      id: 'pr1', set_id: 's1', match_id: 'm1', proposer_side: 'b', slot_at: inMinutes(300), created_at: inMinutes(-13 * 60),
      match: { ...soonMatch(), status: 'scheduled' },
    }
    proposalRows = [
      { ...row, set_id: 'young', created_at: inMinutes(-60) },
      { ...row, set_id: 'stale', slot_at: inMinutes(-1) },
      { ...row, set_id: 'stale' },
      { ...row, set_id: 'done', match: { ...soonMatch(), status: 'completed' } },
    ]
    expect(await (await POST(authed())).json()).toEqual({ reminded: 0 })
    expect(notifyBoth).not.toHaveBeenCalled()
  })
})

describe('fixture-reminders deadline warnings', () => {
  beforeEach(() => {
    process.env.CRON_SECRET = 's3cret'
    notify.mockClear()
    notifyBoth.mockClear()
    existingKeys = new Set()
    claimed.clear()
    proposalRows = []
  })

  const due = (hoursAway: number, over: Record<string, unknown> = {}) => ({
    ...soonMatch(), scheduled_at: inMinutes(-48 * 60), play_by: inMinutes(hoursAway * 60), match_results: [{ count: 0 }], ...over,
  })

  it('warns each player once at 24 hours, in app only', async () => {
    matchRows = [due(20)]
    expect(await (await POST(authed())).json()).toEqual({ reminded: 2 })
    expect(await (await POST(authed())).json()).toEqual({ reminded: 0 })
    expect(notify).not.toHaveBeenCalled()
    expect(notifyBoth.mock.calls[0]?.[1]).toMatchObject({ type: 'match_deadline', opponent: 'B', tournament: 'Cup' })
  })

  it('warns again at 6 hours, with its own key', async () => {
    const m = due(5)
    matchRows = [m]
    claimed.add(`match_deadline24:m1:pa:${m.play_by}`)
    expect(await (await POST(authed())).json()).toEqual({ reminded: 2 })
    expect(Array.from(claimed)).toContain(`match_deadline6:m1:pa:${m.play_by}`)
  })

  it('stays quiet when a result is already in, or the deadline is far or past', async () => {
    matchRows = [due(5, { match_results: [{ count: 1 }] }), due(30), due(-1)]
    expect(await (await POST(authed())).json()).toEqual({ reminded: 0 })
    expect(notifyBoth).not.toHaveBeenCalled()
  })
})
