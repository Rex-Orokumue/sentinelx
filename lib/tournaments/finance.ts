// A cup's money in whole naira, computed from rows the caller has already read.
export interface FinanceCup {
  registration_fee: number | null
  prize_pool: number | null
  prize_second: number | null
  prize_third: number | null
  sponsor_amount: number | null
}

export interface FinanceRegistration {
  payment_status: string
  payment_source: string | null
  paystack_reference?: string | null
  /** Set on a substitute: they took a paid player's place and paid nothing. */
  replaces_registration_id?: string | null
  fee_waived: boolean
  coin_discount_naira: number | null
}

// Fees use the cup's current registration_fee: the amount paid is not stored per entry.
export function cupFinance(cup: FinanceCup, registrations: FinanceRegistration[]) {
  const fee = cup.registration_fee ?? 0
  const bySource: Record<string, number> = {}
  let paidEntries = 0
  let waivedEntries = 0
  let refundedEntries = 0
  let feeIncome = 0
  let coinDiscounts = 0
  let refundedAmount = 0

  for (const r of registrations) {
    const discount = Math.min(fee, r.coin_discount_naira ?? 0)
    if (r.payment_status === 'refunded') {
      refundedEntries += 1
      if (!r.fee_waived) refundedAmount += fee - discount
    } else if (r.payment_status === 'paid' && r.fee_waived) {
      waivedEntries += 1
    } else if (r.payment_status === 'paid' && !r.replaces_registration_id) {
      paidEntries += 1
      coinDiscounts += discount
      feeIncome += fee - discount
      const source = r.payment_source ?? (r.paystack_reference ? 'paystack' : 'other')
      bySource[source] = (bySource[source] ?? 0) + (fee - discount)
    }
  }

  const prizePool = cup.prize_pool ?? 0
  const prizeSecond = cup.prize_second ?? 0
  const prizeThird = cup.prize_third ?? 0
  const sponsorAmount = cup.sponsor_amount ?? 0
  return {
    paidEntries, waivedEntries, refundedEntries,
    feeIncome, coinDiscounts, refundedAmount, bySource,
    prizePool, prizeFirst: Math.max(0, prizePool - prizeSecond - prizeThird), prizeSecond, prizeThird,
    sponsorAmount, margin: feeIncome + sponsorAmount - prizePool,
  }
}

export type CupFinance = ReturnType<typeof cupFinance>

export function sumFinance(cups: CupFinance[]) {
  const total = (key: 'paidEntries' | 'feeIncome' | 'prizePool' | 'sponsorAmount' | 'margin') =>
    cups.reduce((sum, c) => sum + c[key], 0)
  return {
    paidEntries: total('paidEntries'), feeIncome: total('feeIncome'), prizePool: total('prizePool'),
    sponsorAmount: total('sponsorAmount'), margin: total('margin'),
  }
}
