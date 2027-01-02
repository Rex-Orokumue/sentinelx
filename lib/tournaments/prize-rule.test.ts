import { describe, it, expect } from 'vitest'
import { prizeCheck } from './prize-rule'

const base = { registrationFee: 500, maxPlayers: 32, prizePool: 12000, sponsorAmount: 0 }

describe('prizeCheck', () => {
  it('allows exactly 75% of fee income and warns one naira over', () => {
    expect(prizeCheck(base)).toEqual({ expectedIncome: 16000, fundedByFees: 12000, margin: 4000, warn: false })
    expect(prizeCheck({ ...base, prizePool: 12001 }).warn).toBe(true)
  })
  it('takes sponsor money off what fees must fund', () => {
    expect(prizeCheck({ ...base, prizePool: 20000, sponsorAmount: 10000 })).toEqual({ expectedIncome: 16000, fundedByFees: 10000, margin: 6000, warn: false })
    expect(prizeCheck({ ...base, prizePool: 5000, sponsorAmount: 10000 }).fundedByFees).toBe(0)
  })
  it('warns on a free cup with an unfunded prize, not one with no prize', () => {
    expect(prizeCheck({ ...base, registrationFee: 0 }).warn).toBe(true)
    expect(prizeCheck({ ...base, registrationFee: 0, prizePool: 0 }).warn).toBe(false)
  })
  it('treats no capacity as no income', () => {
    expect(prizeCheck({ ...base, maxPlayers: 0 })).toMatchObject({ expectedIncome: 0, margin: -12000, warn: true })
  })
})
