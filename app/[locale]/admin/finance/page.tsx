import type { Metadata } from 'next'
import Link from 'next/link'
import { requireAdmin } from '@/lib/admin/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { getRecentCupFinance } from '@/lib/admin/finance-data'
import { signedNaira } from '@/components/admin/FinanceBreakdown'
import { formatNaira } from '@/lib/format'

export const metadata: Metadata = { title: 'Finance · Admin · SentinelX' }

export default async function FinancePage() {
  await requireAdmin()
  const { cups, total } = await getRecentCupFinance(createAdminClient())

  return (
    <section className="max-w-xl">
      <h2 className="mb-1 text-base font-bold text-white">Finance</h2>
      <p className="mb-4 text-sm text-slate-400">
        Last {cups.length} cups: {formatNaira(total.feeIncome)} in fees, {formatNaira(total.sponsorAmount)} from sponsors,{' '}
        {formatNaira(total.prizePool)} in prizes, margin {signedNaira(total.margin)}.
      </p>
      <ul className="space-y-2">
        {cups.map(({ cup, finance }) => (
          <li key={cup.id}>
            <Link
              href={`/admin/tournaments/${cup.id}/finance`}
              className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4 hover:border-slate-600"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold text-white">{cup.title}</span>
                <span className="block text-xs text-slate-500">
                  {finance.paidEntries} paid · {formatNaira(finance.feeIncome)} in · {formatNaira(finance.prizePool)} prizes
                </span>
              </span>
              <span className={`shrink-0 text-sm font-black ${finance.margin < 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                {signedNaira(finance.margin)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-slate-500">Fees are worked out from each cup’s current entry fee.</p>
    </section>
  )
}
