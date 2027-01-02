import { formatNaira } from '@/lib/format'
import { prizeCheck } from '@/lib/tournaments/prize-rule'

// Advisory: saving is never blocked.
export function PrizeRuleNote({
  registrationFee,
  maxPlayers,
  prizePool,
  sponsorAmount,
}: {
  registrationFee: string
  maxPlayers: string
  prizePool: string
  sponsorAmount: string
}) {
  const players = Number(maxPlayers)
  if (!players) return <p className="text-xs text-slate-500">Set max players to check the prize rule.</p>
  const check = prizeCheck({
    registrationFee: Number(registrationFee) || 0,
    maxPlayers: players,
    prizePool: Number(prizePool) || 0,
    sponsorAmount: Number(sponsorAmount) || 0,
  })
  const margin = check.margin < 0 ? `−${formatNaira(-check.margin)}` : formatNaira(check.margin)
  return (
    <p
      className={`rounded-lg border px-3 py-2 text-xs ${
        check.warn ? 'border-amber-500/40 bg-amber-500/10 text-amber-300' : 'border-slate-800 text-slate-400'
      }`}
    >
      Full cup: {formatNaira(check.expectedIncome)} in fees, {formatNaira(check.fundedByFees)} of prizes paid from them,
      margin {margin}.
      {check.warn && ' Fees are funding more than 75% of their total — add a sponsor or lower the prizes.'}
    </p>
  )
}
