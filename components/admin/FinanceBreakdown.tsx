import { formatNaira } from '@/lib/format'
import type { CupFinance } from '@/lib/tournaments/finance'

export const signedNaira = (n: number) => (n < 0 ? `−${formatNaira(-n)}` : formatNaira(n))

const SOURCE_LABEL: Record<string, string> = { paystack: 'Paystack', wallet: 'Wallet', manual: 'Paid outside', free: 'Free', other: 'Not recorded' }

export function FinanceBreakdown({ finance: f, sponsorName }: { finance: CupFinance; sponsorName: string | null }) {
  const rows: [string, string][] = [
    [`Fee income (${f.paidEntries} paid)`, formatNaira(f.feeIncome)],
    ...Object.entries(f.bySource).map(([source, amount]): [string, string] => [`via ${SOURCE_LABEL[source] ?? source}`, formatNaira(amount)]),
    ['Coin discounts given', formatNaira(f.coinDiscounts)],
    ['Waived entries', String(f.waivedEntries)],
    [`Refunded (${f.refundedEntries})`, formatNaira(f.refundedAmount)],
    [sponsorName ? `Sponsor: ${sponsorName}` : 'Sponsor', formatNaira(f.sponsorAmount)],
    ['1st prize', formatNaira(f.prizeFirst)],
    ['2nd prize', formatNaira(f.prizeSecond)],
    ['3rd prize', formatNaira(f.prizeThird)],
    ['Prize pool', formatNaira(f.prizePool)],
  ]
  return (
    <dl className="rounded-2xl border border-slate-800 bg-slate-900 p-4 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-3 py-1">
          <dt className={`min-w-0 break-words text-slate-400 ${label.startsWith('via ') ? 'pl-3' : ''}`}>{label}</dt>
          <dd className="shrink-0 text-white">{value}</dd>
        </div>
      ))}
      <div className="mt-2 flex justify-between gap-3 border-t border-slate-800 pt-2 font-black">
        <dt className="text-slate-300">Margin</dt>
        <dd className={f.margin < 0 ? 'text-red-400' : 'text-emerald-400'}>{signedNaira(f.margin)}</dd>
      </div>
    </dl>
  )
}
