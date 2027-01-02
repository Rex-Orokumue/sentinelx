import { describe, it, expect } from 'vitest'
import { buildRegistrationState } from './registration-state-service'

function fakeSupabase(opts: {
  tournament: { id: string; status: string; registration_fee: number; max_players: number | null; invitation_only: boolean; rules: string | null; accepts_coins: boolean } | null
  paidCount?: number
  existing?: { id: string; payment_status: string; status: string; offered_at?: string; offer_expires_at?: string } | null
}) {
  return {
    from: (table: string) => {
      if (table === 'tournaments') {
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: opts.tournament }) }) }) }
      }
      if (table === 'tournament_registrations') {
        return {
          select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: opts.existing ?? null }) }) }) }),
        }
      }
      throw new Error(`unexpected table ${table}`)
    },
  } as never
}

function fakeAdmin(opts: { waiver?: { id: string } | null; paid?: number; held?: number } = {}) {
  return {
    from: (table: string) => {
      if (table === 'tournament_registrations') {
        return {
          select: () => {
            let holds = false
            const q = { eq: () => q, gt: () => ((holds = true), q), then: (r: (v: unknown) => void) => r({ count: holds ? (opts.held ?? 0) : (opts.paid ?? 0) }) }
            return q
          },
        }
      }
      if (table !== 'tournament_fee_waivers') throw new Error(`unexpected table ${table}`)
      return { select: () => ({ eq: () => ({ eq: () => ({ is: () => ({ maybeSingle: async () => ({ data: opts.waiver ?? null }) }) }) }) }) }
    },
  } as never
}

const openTournament = { id: 't1', status: 'registration_open', registration_fee: 500, max_players: 8, invitation_only: false, rules: 'Be nice', accepts_coins: true }

describe('buildRegistrationState', () => {
  it('returns null when the tournament does not exist', async () => {
    const result = await buildRegistrationState(fakeSupabase({ tournament: null }), fakeAdmin(), 't1', 'u1')
    expect(result).toBeNull()
  })

  it('reports guest with no waiver/coin-discount detail for a logged-out visitor', async () => {
    const result = await buildRegistrationState(fakeSupabase({ tournament: openTournament }), fakeAdmin(), 't1', null)
    expect(result).toEqual({ view: 'guest', feeNaira: 500, hasWaiver: false, coinDiscountEligible: false, agreementRequired: true })
  })

  it('reports can_register with coin-discount eligible when fee >= 500 and no waiver', async () => {
    const result = await buildRegistrationState(fakeSupabase({ tournament: openTournament }), fakeAdmin(), 't1', 'u1')
    expect(result).toEqual({ view: 'can_register', feeNaira: 500, hasWaiver: false, coinDiscountEligible: true, agreementRequired: true })
  })

  it('reports hasWaiver:true and coinDiscountEligible:false when an unredeemed waiver exists', async () => {
    const result = await buildRegistrationState(fakeSupabase({ tournament: openTournament }), fakeAdmin({ waiver: { id: 'w1' } }), 't1', 'u1')
    expect(result).toEqual({ view: 'can_register', feeNaira: 500, hasWaiver: true, coinDiscountEligible: false, agreementRequired: true })
  })

  it('is not coin-discount eligible under the 500-naira floor', async () => {
    const cheap = { ...openTournament, registration_fee: 300 }
    const result = await buildRegistrationState(fakeSupabase({ tournament: cheap }), fakeAdmin(), 't1', 'u1')
    expect(result?.coinDiscountEligible).toBe(false)
  })

  it('is not coin-discount eligible when the tournament does not accept coins', async () => {
    const noCoins = { ...openTournament, accepts_coins: false }
    const result = await buildRegistrationState(fakeSupabase({ tournament: noCoins }), fakeAdmin(), 't1', 'u1')
    expect(result?.coinDiscountEligible).toBe(false)
  })

  it('reports registered for an existing paid registration', async () => {
    const result = await buildRegistrationState(
      fakeSupabase({ tournament: openTournament, existing: { id: 'r1', payment_status: 'paid', status: 'active' } }),
      fakeAdmin(), 't1', 'u1',
    )
    expect(result?.view).toBe('registered')
  })

  it('reports closed once registration has closed, distinct from full', async () => {
    const closed = { ...openTournament, status: 'registration_closed' }
    const result = await buildRegistrationState(fakeSupabase({ tournament: closed }), fakeAdmin(), 't1', 'u1')
    expect(result?.view).toBe('closed')
  })

  it('reports full (not closed) when capacity is reached while registration is still open', async () => {
    const result = await buildRegistrationState(fakeSupabase({ tournament: openTournament }), fakeAdmin({ paid: 8 }), 't1', 'u1')
    expect(result?.view).toBe('full')
  })

  it('counts held waitlist offers on a free cup', async () => {
    const free = { ...openTournament, registration_fee: 0 }
    const result = await buildRegistrationState(fakeSupabase({ tournament: free }), fakeAdmin({ paid: 7, held: 1 }), 't1', 'u1')
    expect(result?.view).toBe('full')
  })

  it('lets a player whose offer lapsed register when there is room', async () => {
    const free = { ...openTournament, registration_fee: 0 }
    const gone = new Date(Date.now() - 1000).toISOString()
    const existing = { id: 'r1', payment_status: 'pending', status: 'waitlisted', offered_at: gone, offer_expires_at: gone }
    const result = await buildRegistrationState(fakeSupabase({ tournament: free, existing }), fakeAdmin({ paid: 7 }), 't1', 'u1')
    expect(result?.view).toBe('can_register')
  })

  it('sets agreementRequired false when the tournament has no rules text', async () => {
    const noRules = { ...openTournament, rules: null }
    const result = await buildRegistrationState(fakeSupabase({ tournament: noRules }), fakeAdmin(), 't1', 'u1')
    expect(result?.agreementRequired).toBe(false)
  })
})
