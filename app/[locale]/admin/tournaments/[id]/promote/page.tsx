import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireStaff } from '@/lib/admin/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { getPromoKit } from '@/lib/tournaments/promo-service'
import { addPromoChecklist, setPromoStep } from '@/lib/tournaments/promo-actions'
import { PromoKit } from '@/components/admin/PromoKit'
import { PromoChecklist } from '@/components/admin/PromoChecklist'

export const metadata: Metadata = { title: 'Promote · Admin · SentinelX' }

export default async function PromotePage({ params }: { params: { id: string } }) {
  await requireStaff()
  const kit = await getPromoKit(createAdminClient(), params.id)
  if (!kit) notFound()

  return (
    <section className="max-w-xl space-y-6">
      <div>
        <Link href={`/admin/tournaments/${kit.id}/edit`} className="text-sm text-violet-400 hover:text-violet-300">
          ← {kit.title}
        </Link>
        <h2 className="mt-2 text-base font-bold text-white">Promote</h2>
      </div>
      {kit.status === 'draft' ? (
        <p className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-300">
          Open registration first: a draft cup has no public page to share.
        </p>
      ) : (
        <>
          <PromoKit text={kit.text} url={kit.url} posterHref={`/admin/tournaments/${kit.id}/poster`} />
          <div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-widest text-slate-500">Checklist</h3>
            {kit.steps.length > 0 ? (
              <PromoChecklist tournamentId={kit.id} steps={kit.steps} now={new Date()} toggle={setPromoStep} />
            ) : (
              <form action={addPromoChecklist}>
                <input type="hidden" name="tournamentId" value={kit.id} />
                <button type="submit" className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-bold text-white hover:bg-violet-500">
                  Create the checklist
                </button>
              </form>
            )}
          </div>
        </>
      )}
    </section>
  )
}
