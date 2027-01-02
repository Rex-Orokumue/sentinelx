import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/paystack/server', () => ({ initializeTransaction: vi.fn(), buildReference: vi.fn() }))
vi.mock('@/lib/coins/service', () => ({ getCoinBalance: vi.fn(), recordCoinTransaction: vi.fn(), spendCoins: vi.fn() }))
vi.mock('@/lib/referrals/credit', () => ({ settleReferralForPaidEntry: vi.fn() }))
vi.mock('./squad-membership', () => ({ finalizeSquadJoin: vi.fn() }))
vi.mock('@/lib/settings/restriction', () => ({ assertNotPendingDeletion: vi.fn().mockResolvedValue(null) }))

import { performRegisterForTournament } from './register-service'

beforeEach(async () => {
  vi.clearAllMocks()
  const { assertNotPendingDeletion } = await import('@/lib/settings/restriction')
  vi.mocked(assertNotPendingDeletion).mockResolvedValue(null)
})

const baseInput = { displayName: 'Ada', whatsapp: '+2348012345678', registrationDetails: { club_name: 'FC Test' }, agreedToRules: true, coinsUsed: 0, squadId: null }

function fakeSupabase(opts: {
  profile?: { username: string | null }
  tournament?: Record<string, unknown> | null
  paidCount?: number
  existing?: { id: string; payment_status: string; coins_used?: number; coin_discount_naira?: number; status?: string } | null
  squad?: Record<string, unknown> | null
  squadMemberCount?: number
}) {
  return {
    auth: { getUser: async () => ({ data: { user: { email: 'ada@test.example' } } }) },
    from: (table: string) => {
      if (table === 'profiles') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: opts.profile ?? { username: 'ada' } }) }) }) }
      if (table === 'tournaments') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: opts.tournament === undefined ? defaultTournament : opts.tournament }) }) }) }
      if (table === 'tournament_registrations') {
        return {
          select: (_cols: string, meta?: { count?: string; head?: boolean }) => {
            if (meta?.count) return { eq: () => ({ eq: () => Promise.resolve({ count: opts.paidCount ?? 0 }) }) }
            return { eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: opts.existing ?? null }) }) }) }
          },
        }
      }
      if (table === 'squads') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: opts.squad ?? null }) }) }) }
      if (table === 'squad_members') return { select: () => ({ eq: () => Promise.resolve({ count: opts.squadMemberCount ?? 0 }) }) }
      throw new Error(`unexpected table ${table}`)
    },
  } as never
}

const defaultTournament = { id: 't1', slug: 'test-cup', status: 'registration_open', max_players: 8, rules: 'Be nice', registration_fee: 500, invitation_only: false, entry_unit: 'solo', squad_size: null, accepts_coins: true }

function fakeAdmin(opts: {
  waiver?: { id: string } | null
  redeemedRows?: number
  insertError?: boolean
  held?: number
  paid?: number
} = {}) {
  const insert = vi.fn(() => ({ select: () => ({ single: async () => opts.insertError ? { error: { message: 'boom' }, data: null } : { data: { id: 'reg1' }, error: null } }) }))
  const update = vi.fn(() => ({ eq: () => ({ is: () => ({ select: async () => ({ data: opts.redeemedRows === 0 ? [] : [{ id: opts.waiver?.id ?? 'w1' }] }) }) }) }))
  const plainUpdate = vi.fn(() => ({ eq: () => Promise.resolve({ error: null }) }))
  return {
    from: (table: string) => {
      if (table === 'tournament_fee_waivers') return { select: () => ({ eq: () => ({ eq: () => ({ is: () => ({ maybeSingle: async () => ({ data: opts.waiver ?? null }) }) }) }) }), update }
      if (table === 'tournament_registrations') {
        const count = () => {
          let holds = false
          const q = { eq: () => q, gt: () => ((holds = true), q), then: (r: (v: unknown) => void) => r({ count: holds ? (opts.held ?? 0) : (opts.paid ?? 0) }) }
          return q
        }
        return { insert, update: plainUpdate, select: count }
      }
      throw new Error(`unexpected admin table ${table}`)
    },
  } as never
}

describe('performRegisterForTournament', () => {
  it('needs_username when the caller has no claimed username', async () => {
    const result = await performRegisterForTournament(fakeSupabase({ profile: { username: null } }), fakeAdmin(), 'u1', 't1', baseInput)
    expect(result).toEqual({ ok: false, errorCode: 'needs_username' })
  })

  it('tournament_not_found for an unknown tournament', async () => {
    const result = await performRegisterForTournament(fakeSupabase({ tournament: null }), fakeAdmin(), 'u1', 't1', baseInput)
    expect(result).toEqual({ ok: false, errorCode: 'tournament_not_found' })
  })

  it('rules_agreement_required when rules exist and agreedToRules is false', async () => {
    const result = await performRegisterForTournament(fakeSupabase({}), fakeAdmin(), 'u1', 't1', { ...baseInput, agreedToRules: false })
    expect(result).toEqual({ ok: false, errorCode: 'rules_agreement_required' })
  })

  it('already_registered when a paid registration exists', async () => {
    const result = await performRegisterForTournament(fakeSupabase({ existing: { id: 'r1', payment_status: 'paid' } }), fakeAdmin(), 'u1', 't1', baseInput)
    expect(result).toEqual({ ok: false, errorCode: 'already_registered' })
  })

  it('tournament_full when paid count meets capacity', async () => {
    // A new entrant's own client cannot see other players' rows, so it counts 0.
    const result = await performRegisterForTournament(fakeSupabase({ paidCount: 0 }), fakeAdmin({ paid: 8 }), 'u1', 't1', baseInput)
    expect(result).toEqual({ ok: false, errorCode: 'tournament_full' })
  })

  const free = { ...defaultTournament, registration_fee: 0 }
  const waiting = (offerExpiresAt: string | null) => ({
    id: 'r9', payment_status: 'pending', status: 'waitlisted', offered_at: offerExpiresAt, offer_expires_at: offerExpiresAt,
  })
  const ago = new Date(Date.now() - 3_600_000).toISOString()

  it('a player who missed an offer can register again when there is room', async () => {
    const result = await performRegisterForTournament(fakeSupabase({ tournament: free, existing: waiting(ago) }), fakeAdmin({ paid: 7 }), 'u1', 't1', baseInput)
    expect(result).toEqual({ ok: true, status: 'confirmed', tournamentSlug: 'test-cup' })
  })

  it('a player still waiting for an offer cannot register directly', async () => {
    const result = await performRegisterForTournament(fakeSupabase({ tournament: free, existing: waiting(null) }), fakeAdmin({ paid: 7 }), 'u1', 't1', baseInput)
    expect(result).toEqual({ ok: false, errorCode: 'tournament_full' })
  })

  it('invitation_only rejects the public form', async () => {
    const result = await performRegisterForTournament(fakeSupabase({ tournament: { ...defaultTournament, invitation_only: true } }), fakeAdmin(), 'u1', 't1', baseInput)
    expect(result).toEqual({ ok: false, errorCode: 'invitation_only' })
  })

  it('registration_closed when status is not registration_open', async () => {
    const result = await performRegisterForTournament(fakeSupabase({ tournament: { ...defaultTournament, status: 'registration_closed' } }), fakeAdmin(), 'u1', 't1', baseInput)
    expect(result).toEqual({ ok: false, errorCode: 'registration_closed' })
  })

  it('squads_not_available when a solo tournament receives a squadId', async () => {
    const result = await performRegisterForTournament(fakeSupabase({ tournament: defaultTournament }), fakeAdmin(), 'u1', 't1', { ...baseInput, squadId: 'sq1' })
    expect(result).toEqual({ ok: false, errorCode: 'squads_not_available' })
  })

  it('confirms immediately via a waiver, redeeming it exactly once', async () => {
    const admin = fakeAdmin({ waiver: { id: 'w1' } })
    const result = await performRegisterForTournament(fakeSupabase({}), admin, 'u1', 't1', baseInput)
    expect(result).toEqual({ ok: true, status: 'confirmed', tournamentSlug: 'test-cup' })
  })

  it('reports registration_failed when the waiver was already redeemed by a raced request', async () => {
    const admin = fakeAdmin({ waiver: { id: 'w1' }, redeemedRows: 0 })
    const result = await performRegisterForTournament(fakeSupabase({}), admin, 'u1', 't1', baseInput)
    expect(result).toEqual({ ok: false, errorCode: 'registration_failed' })
  })

  it('confirms immediately for a zero-fee tournament with no waiver', async () => {
    const result = await performRegisterForTournament(fakeSupabase({ tournament: { ...defaultTournament, registration_fee: 0 } }), fakeAdmin(), 'u1', 't1', baseInput)
    expect(result).toEqual({ ok: true, status: 'confirmed', tournamentSlug: 'test-cup' })
  })

  it('rejects a coin discount when the strict spend is refused, before any registration is written', async () => {
    const { spendCoins } = await import('@/lib/coins/service')
    vi.mocked(spendCoins).mockResolvedValue({ ok: false, reason: 'insufficient' })
    const admin = fakeAdmin()
    const result = await performRegisterForTournament(fakeSupabase({}), admin, 'u1', 't1', { ...baseInput, coinsUsed: 1000 })
    expect(result).toEqual({ ok: false, errorCode: 'insufficient_coins' })
  })

  it('reports registration_failed, not insufficient_coins, when the coin service is unavailable', async () => {
    const { spendCoins } = await import('@/lib/coins/service')
    vi.mocked(spendCoins).mockResolvedValue({ ok: false, reason: 'unavailable' })
    const result = await performRegisterForTournament(fakeSupabase({}), fakeAdmin(), 'u1', 't1', { ...baseInput, coinsUsed: 1000 })
    expect(result).toEqual({ ok: false, errorCode: 'registration_failed' })
  })

  it('confirms immediately when a full coin discount brings the fee to zero', async () => {
    const { spendCoins } = await import('@/lib/coins/service')
    vi.mocked(spendCoins).mockResolvedValue({ ok: true, balance: 1000 })
    const result = await performRegisterForTournament(fakeSupabase({}), fakeAdmin(), 'u1', 't1', { ...baseInput, coinsUsed: 1000 })
    expect(result).toEqual({ ok: true, status: 'confirmed', tournamentSlug: 'test-cup' })
    expect(spendCoins).toHaveBeenCalledWith(expect.anything(), 'u1', 1000, 'entry_discount', 't1', expect.any(String))
  })

  it('ignores an out-of-range coinsUsed on a sub-500 tournament rather than erroring', async () => {
    const { spendCoins } = await import('@/lib/coins/service')
    vi.mocked(spendCoins).mockClear()
    const result = await performRegisterForTournament(fakeSupabase({ tournament: { ...defaultTournament, registration_fee: 300 } }), fakeAdmin(), 'u1', 't1', { ...baseInput, coinsUsed: 500 })
    expect(spendCoins).not.toHaveBeenCalled()
    expect(result).toMatchObject({ ok: true, status: 'pending' })
  })

  it('initializes a Paystack transaction and returns pending for a full-price registration', async () => {
    const { initializeTransaction, buildReference } = await import('@/lib/paystack/server')
    vi.mocked(buildReference).mockReturnValue('ref-abc')
    vi.mocked(initializeTransaction).mockResolvedValue('https://paystack.test/pay/ref-abc')
    const result = await performRegisterForTournament(fakeSupabase({}), fakeAdmin(), 'u1', 't1', baseInput)
    expect(result).toEqual({ ok: true, status: 'pending', authorizationUrl: 'https://paystack.test/pay/ref-abc', reference: 'ref-abc', tournamentSlug: 'test-cup' })
  })

  it('reports payment_init_failed without leaking the Paystack error detail', async () => {
    const { initializeTransaction, buildReference } = await import('@/lib/paystack/server')
    vi.mocked(buildReference).mockReturnValue('ref-abc')
    vi.mocked(initializeTransaction).mockRejectedValue(new Error('paystack secret key invalid'))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const result = await performRegisterForTournament(fakeSupabase({}), fakeAdmin(), 'u1', 't1', baseInput)
    expect(result).toEqual({ ok: false, errorCode: 'payment_init_failed' })
    spy.mockRestore()
  })
})

describe('performRegisterForTournament — registration name', () => {
  it("records the account's username, not the name sent by the client", async () => {
    const insert = vi.fn(() => ({ select: () => ({ single: async () => ({ data: { id: 'reg1' }, error: null }) }) }))
    const admin = {
      from: (table: string) =>
        table === 'tournament_fee_waivers'
          ? { select: () => ({ eq: () => ({ eq: () => ({ is: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) }) }
          : { insert, select: () => { const held = { eq: () => held, gt: () => held, then: (r: (v: unknown) => void) => r({ count: 0 }) }; return held } },
    } as never
    const supabase = fakeSupabase({ profile: { username: 'ada' }, tournament: { ...defaultTournament, registration_fee: 0 } })

    await performRegisterForTournament(supabase, admin, 'u1', 't1', { ...baseInput, displayName: 'Something Else' })

    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ reg_display_name: 'ada' }))
  })
})

describe('performRegisterForTournament — coins switched off or already spent', () => {
  it('refuses coins, spending nothing, when the tournament does not accept them', async () => {
    const { spendCoins } = await import('@/lib/coins/service')
    const result = await performRegisterForTournament(
      fakeSupabase({ tournament: { ...defaultTournament, accepts_coins: false } }), fakeAdmin(), 'u1', 't1', { ...baseInput, coinsUsed: 1000 })
    expect(result).toEqual({ ok: false, errorCode: 'coins_not_accepted' })
    expect(spendCoins).not.toHaveBeenCalled()
  })

  it.each([0, 500])('keeps the discount on a retried pending payment without spending again (coinsUsed %i)', async (coinsUsed) => {
    const { spendCoins } = await import('@/lib/coins/service')
    const { initializeTransaction, buildReference } = await import('@/lib/paystack/server')
    vi.mocked(buildReference).mockReturnValue('ref-abc')
    vi.mocked(initializeTransaction).mockResolvedValue('https://paystack.test/pay/ref-abc')
    const existing = { id: 'r1', payment_status: 'pending', coins_used: 500, coin_discount_naira: 250 }
    const result = await performRegisterForTournament(
      fakeSupabase({ existing, tournament: { ...defaultTournament, accepts_coins: false } }), fakeAdmin(), 'u1', 't1', { ...baseInput, coinsUsed })
    expect(result).toMatchObject({ ok: true, status: 'pending' })
    expect(spendCoins).not.toHaveBeenCalled()
    expect(initializeTransaction).toHaveBeenCalledWith(expect.objectContaining({ amountKobo: 25000 }))
  })
})

describe('released, removed and waitlisted entries', () => {
  const run = (existing: { id: string; payment_status: string; status: string }) =>
    performRegisterForTournament(fakeSupabase({ existing }), fakeAdmin(), 'u1', 't1', baseInput)

  it('cannot pay their way back in after release or removal', async () => {
    const refused = { ok: false, errorCode: 'registration_closed' }
    expect(await run({ id: 'r1', payment_status: 'refunded', status: 'removed' })).toEqual(refused)
    expect(await run({ id: 'r1', payment_status: 'pending', status: 'disqualified' })).toEqual(refused)
  })

  it('cannot register over a waitlist entry', async () => {
    expect(await run({ id: 'r1', payment_status: 'pending', status: 'waitlisted' })).toEqual({ ok: false, errorCode: 'tournament_full' })
  })

  it('counts a spot held for the waitlist as taken', async () => {
    const tournament = { ...defaultTournament, registration_fee: 0, max_players: 2 }
    const result = await performRegisterForTournament(fakeSupabase({ tournament }), fakeAdmin({ paid: 1, held: 1 }), 'u1', 't1', baseInput)
    expect(result).toEqual({ ok: false, errorCode: 'tournament_full' })
  })
})
