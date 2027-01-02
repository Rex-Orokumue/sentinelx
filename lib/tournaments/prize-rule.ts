// Advisory only: prizes funded by entry fees should stay within this share of a full cup's fees.
export const PRIZE_RULE_MAX_SHARE = 0.75

export interface PrizeCheckInput {
  registrationFee: number
  maxPlayers: number
  prizePool: number // total, including 2nd and 3rd place
  sponsorAmount: number
}

export function prizeCheck({ registrationFee, maxPlayers, prizePool, sponsorAmount }: PrizeCheckInput) {
  const expectedIncome = registrationFee * maxPlayers
  const fundedByFees = Math.max(0, prizePool - sponsorAmount)
  return {
    expectedIncome,
    fundedByFees,
    margin: expectedIncome - fundedByFees,
    warn: fundedByFees > PRIZE_RULE_MAX_SHARE * expectedIncome,
  }
}
