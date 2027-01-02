import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCupFinance } from '@/lib/admin/finance-data'
import { FinanceBreakdown } from '@/components/admin/FinanceBreakdown'

export const metadata: Metadata = { title: 'Cup finance · Admin · SentinelX' }

export default async function CupFinancePage({ params }: { params: { id: string } }) {
  await requireAdmin()
  const result = await getCupFinance(createAdminClient(), params.id)
  if (!result) notFound()

  return (
    <section className="max-w-xl">
      <Link href="/admin/finance" className="text-sm text-violet-400 hover:text-violet-300">← Finance</Link>
      <h2 className="mb-4 mt-2 text-base font-bold text-white">{result.cup.title}</h2>
      <FinanceBreakdown finance={result.finance} sponsorName={result.cup.sponsorName} />
      <p className="mt-3 text-xs text-slate-500">Fees are worked out from the cup’s current entry fee.</p>
    </section>
  )
}
