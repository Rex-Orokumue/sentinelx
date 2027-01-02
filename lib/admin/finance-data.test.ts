import { describe, it, expect } from 'vitest'
import { fakeSupabase } from '@/lib/testing/fake-supabase'
import { getCupFinance, getRecentCupFinance } from './finance-data'

const cup = (o: Record<string, unknown> = {}) => ({
  id: 'c1', title: 'DLS Cup', status: 'completed', is_test: false, registration_fee: 500, prize_pool: 1000, prize_second: 300, prize_third: null,
  sponsor_name: 'Zolarux', sponsor_amount: 200, tournament_start: '2027-01-08T17:00:00Z', ...o,
})
const reg = (o: Record<string, unknown> = {}) => ({ tournament_id: 'c1', payment_status: 'paid', payment_source: null, fee_waived: false, coin_discount_naira: 0, ...o })

const client = (cups: Record<string, unknown>[], regs: Record<string, unknown>[]) =>
  fakeSupabase({ tournaments: cups, tournament_registrations: regs }).client as never

describe('getCupFinance', () => {
  it('matches the cup’s own rows', async () => {
    const result = await getCupFinance(
      client([cup()], [reg({ payment_source: 'wallet' }), reg({ coin_discount_naira: 100 }), reg({ fee_waived: true }), reg({ payment_status: 'refunded' }), reg({ tournament_id: 'x' })]),
      'c1',
    )
    expect(result!.cup.sponsorName).toBe('Zolarux')
    expect(result!.finance).toMatchObject({
      paidEntries: 2, waivedEntries: 1, refundedEntries: 1, feeIncome: 900, coinDiscounts: 100, refundedAmount: 500,
      prizeFirst: 700, prizeSecond: 300, sponsorAmount: 200, margin: 100,
    })
  })
  it('is null for an unknown cup', async () => {
    expect(await getCupFinance(client([], []), 'nope')).toBeNull()
  })
})

describe('getRecentCupFinance', () => {
  it('totals real cups that reached players, not drafts, cancelled or test cups', async () => {
    const cups = [cup(), cup({ id: 'c2', status: 'draft' }), cup({ id: 'c3', status: 'cancelled' }), cup({ id: 'c4', is_test: true })]
    const result = await getRecentCupFinance(client(cups, [reg(), reg()]))
    expect(result.cups.map((c) => c.cup.id)).toEqual(['c1'])
    expect(result.total).toMatchObject({ paidEntries: 2, feeIncome: 1000, margin: 200 })
  })
})
