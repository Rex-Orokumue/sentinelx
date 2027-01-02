import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import { requireStaff } from '@/lib/admin/auth'
import { StatCard } from '@/components/admin/StatCard'
import { RecomputeButton } from '@/components/admin/RecomputeButton'
import { TodayList } from '@/components/admin/TodayList'
import { MarkStepDone } from '@/components/admin/MarkStepDone'
import { getTodayQueue } from '@/lib/admin/today-queue'
import Link from 'next/link'
import { getAdminNotificationQueue, type AdminNotificationType } from '@/lib/admin/notification-queue'

export const metadata: Metadata = { title: 'Admin · SentinelX Esports' }

export default async function AdminHomePage() {
  const ctx = await requireStaff()
  const supabase = createClient()

  const [today, notifications, activeTournaments, openRegs] = await Promise.all([
    getTodayQueue(ctx.isAdmin ? 'admin' : 'moderator').catch((error) => {
      console.error('[today] could not load', error)
      return null
    }),
    getAdminNotificationQueue(ctx.isAdmin ? 'admin' : 'moderator'),
    supabase.from('tournaments').select('*', { count: 'exact', head: true }).eq('status', 'active'),
    supabase
      .from('tournaments')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'registration_open'),
  ])

  const countOf = (type: AdminNotificationType) => notifications.filter((n) => n.type === type).length
  const pendingResults = countOf('result_needs_review') + countOf('result_disputed')
  const pendingListings = countOf('exchange_listing_pending')
  const pendingWithdrawals = countOf('withdrawal_pending')

  return (
    <section>
      <div className="mb-8 max-w-2xl">
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="text-[11px] font-bold uppercase tracking-widest text-slate-500">Today</h2>
          <Link href="/admin/today" className="text-xs text-violet-400 hover:text-violet-300">
            {today && today.items.length > 5 ? `All ${today.items.length} →` : 'Open →'}
          </Link>
        </div>
        {today ? (
          <TodayList
            items={today.items.slice(0, 5)}
            nextClosing={today.nextClosing}
            renderAction={(item) => <MarkStepDone item={item} />}
          />
        ) : (
          <p className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">Could not load the queue. Refresh to try again.</p>
        )}
      </div>

      <h2 className="mb-4 text-[11px] font-bold uppercase tracking-widest text-slate-500">
        Needs attention
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Pending results" count={pendingResults} href="/admin/results" />
        <StatCard label="Active tournaments" count={activeTournaments.count ?? 0} />
        <StatCard label="Open registrations" count={openRegs.count ?? 0} />
        <StatCard label="Pending listings" count={pendingListings} href="/admin/exchange" />
        {ctx.isAdmin && (
          <StatCard label="Pending withdrawals" count={pendingWithdrawals} href="/admin/wallet" />
        )}
      </div>

      {ctx.isAdmin && (
        <div className="mt-8">
          <h2 className="mb-4 text-[11px] font-bold uppercase tracking-widest text-slate-500">
            Maintenance
          </h2>
          <RecomputeButton />
        </div>
      )}
    </section>
  )
}
