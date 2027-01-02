import { describe, it, expect, vi, beforeEach } from 'vitest'
vi.mock('@/lib/settings/restriction', () => ({ assertNotPendingDeletion: vi.fn().mockResolvedValue(null) }))
import { performJoinWaitlist } from './waitlist-service'

beforeEach(async () => {
  vi.clearAllMocks()
  const { assertNotPendingDeletion } = await import('@/lib/settings/restriction')
  vi.mocked(assertNotPendingDeletion).mockResolvedValue(null)
})

const baseInput = { displayName: 'Ada', whatsapp: '+2348012345678', registrationDetails: { club_name: 'FC Test' }, agreedToRules: true }

function fakeSupabase(opts: { profile?: { username: string | null }; tournament?: Record<string, unknown> | null; existing?: { id: string; status: string } | null }) {
  return {
    from: (table: string) => {
      if (table === 'profiles') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: opts.profile ?? { username: 'ada' } }) }) }) }
      if (table === 'tournaments') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: opts.tournament === undefined ? { id: 't1', slug: 'cup', status: 'registration_closed', rules: 'Be nice' } : opts.tournament }) }) }) }
      if (table === 'tournament_registrations') return { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: opts.existing ?? null }) }) }) }) }
      throw new Error(`unexpected table ${table}`)
    },
  } as never
}

function fakeAdmin(opts: { insertError?: boolean } = {}) {
  return { from: () => ({ insert: async () => ({ error: opts.insertError ? { message: 'boom' } : null }) }) } as never
}

describe('performJoinWaitlist', () => {
  it('needs_username without a claimed username', async () => {
    expect(await performJoinWaitlist(fakeSupabase({ profile: { username: null } }), fakeAdmin(), 'u1', 't1', baseInput)).toEqual({ ok: false, errorCode: 'needs_username' })
  })
  it('tournament_not_found for an unknown tournament', async () => {
    expect(await performJoinWaitlist(fakeSupabase({ tournament: null }), fakeAdmin(), 'u1', 't1', baseInput)).toEqual({ ok: false, errorCode: 'tournament_not_found' })
  })
  it('waitlist_not_open while status is still registration_open', async () => {
    expect(await performJoinWaitlist(fakeSupabase({ tournament: { id: 't1', slug: 'cup', status: 'registration_open', rules: null } }), fakeAdmin(), 'u1', 't1', baseInput)).toEqual({ ok: false, errorCode: 'waitlist_not_open' })
  })
  it('rules_agreement_required when rules exist and agreedToRules is false', async () => {
    expect(await performJoinWaitlist(fakeSupabase({}), fakeAdmin(), 'u1', 't1', { ...baseInput, agreedToRules: false })).toEqual({ ok: false, errorCode: 'rules_agreement_required' })
  })
  it('already_on_waitlist when an existing waitlisted row exists', async () => {
    expect(await performJoinWaitlist(fakeSupabase({ existing: { id: 'r1', status: 'waitlisted' } }), fakeAdmin(), 'u1', 't1', baseInput)).toEqual({ ok: false, errorCode: 'already_on_waitlist' })
  })
  it('already_registered when an existing non-waitlisted row exists', async () => {
    expect(await performJoinWaitlist(fakeSupabase({ existing: { id: 'r1', status: 'active' } }), fakeAdmin(), 'u1', 't1', baseInput)).toEqual({ ok: false, errorCode: 'already_registered' })
  })
  it('succeeds and inserts a waitlisted row', async () => {
    expect(await performJoinWaitlist(fakeSupabase({}), fakeAdmin(), 'u1', 't1', baseInput)).toEqual({ ok: true, tournamentSlug: 'cup' })
  })
  it('waitlist_failed when the insert errors', async () => {
    expect(await performJoinWaitlist(fakeSupabase({}), fakeAdmin({ insertError: true }), 'u1', 't1', baseInput)).toEqual({ ok: false, errorCode: 'waitlist_failed' })
  })
})

describe('performJoinWaitlist — registration name', () => {
  it("records the account's username, not the name sent by the client", async () => {
    const insert = vi.fn(async () => ({ error: null }))
    const admin = { from: () => ({ insert }) } as never

    await performJoinWaitlist(fakeSupabase({}), admin, 'u1', 't1', { ...baseInput, displayName: 'Something Else' })

    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ reg_display_name: 'ada' }))
  })
})

describe('performJoinWaitlist while registration is open', () => {
  const cup = { id: 't1', slug: 'cup', status: 'registration_open', rules: null, registration_fee: 0, entry_unit: 'solo', max_players: 2 }
  const admin = (paid: number) => {
    const inserted: unknown[] = []
    const count = { eq: () => count, then: (r: (v: unknown) => void) => r({ count: paid }) }
    return { inserted, client: { from: () => ({ select: () => count, insert: async (row: unknown) => (inserted.push(row), { error: null }) }) } as never }
  }

  it('takes a player onto the waitlist of a full free cup, with no money', async () => {
    const a = admin(2)
    expect(await performJoinWaitlist(fakeSupabase({ tournament: cup }), a.client, 'u1', 't1', baseInput)).toEqual({ ok: true, tournamentSlug: 'cup' })
    expect(a.inserted[0]).toMatchObject({ status: 'waitlisted', payment_status: 'pending' })
  })
  it('is not open while there is room, or for a paid or squad cup', async () => {
    const closed = { ok: false, errorCode: 'waitlist_not_open' }
    expect(await performJoinWaitlist(fakeSupabase({ tournament: cup }), admin(1).client, 'u1', 't1', baseInput)).toEqual(closed)
    expect(await performJoinWaitlist(fakeSupabase({ tournament: { ...cup, registration_fee: 500 } }), admin(2).client, 'u1', 't1', baseInput)).toEqual(closed)
    expect(await performJoinWaitlist(fakeSupabase({ tournament: { ...cup, entry_unit: 'squad' } }), admin(2).client, 'u1', 't1', baseInput)).toEqual(closed)
  })
})
