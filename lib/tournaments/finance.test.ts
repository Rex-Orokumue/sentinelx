import { describe, it, expect } from 'vitest'
import { cupFinance, sumFinance } from './finance'

const reg = (o: Record<string, unknown> = {}) => ({ payment_status: 'paid', fee_waived: false, coin_discount_naira: 0, payment_source: null, ...o })
const cup = { registration_fee: 500, prize_pool: 2000, prize_second: 500, prize_third: 250, sponsor_amount: 300 }

describe('cupFinance', () => {
  it('adds up paid, waived, discounted and refunded entries', () => {
    const f = cupFinance(cup, [
      reg({ payment_source: 'wallet' }), reg({ payment_source: 'paystack' }), reg({ coin_discount_naira: 200 }),
      reg({ fee_waived: true }), reg({ payment_status: 'refunded' }), reg({ payment_status: 'pending' }),
    ])
    expect(f).toEqual({
      paidEntries: 3, waivedEntries: 1, refundedEntries: 1,
      feeIncome: 1300, coinDiscounts: 200, refundedAmount: 500,
      bySource: { wallet: 500, paystack: 500, other: 300 },
      prizePool: 2000, prizeFirst: 1250, prizeSecond: 500, prizeThird: 250,
      sponsorAmount: 300, margin: -400,
    })
  })
  it('does not count a substitute as a second payment', () => {
    const f = cupFinance(cup, [reg({ payment_source: 'wallet' }), reg({ replaces_registration_id: 'r1' })])
    expect(f).toMatchObject({ paidEntries: 1, feeIncome: 500 })
  })
  it('reads a Paystack reference as a Paystack payment when no source was recorded', () => {
    const f = cupFinance(cup, [reg({ paystack_reference: 'sx_1' }), reg({})])
    expect(f.bySource).toEqual({ paystack: 500, other: 500 })
  })
  it('treats missing amounts as zero', () => {
    const f = cupFinance({ registration_fee: null, prize_pool: null, prize_second: null, prize_third: null, sponsor_amount: null }, [reg()])
    expect(f).toMatchObject({ feeIncome: 0, prizePool: 0, prizeFirst: 0, margin: 0 })
  })
})

describe('sumFinance', () => {
  it('totals the headline figures', () => {
    const f = cupFinance(cup, [reg()])
    expect(sumFinance([f, f])).toEqual({ paidEntries: 2, feeIncome: 1000, prizePool: 4000, sponsorAmount: 600, margin: -2400 })
  })
})
