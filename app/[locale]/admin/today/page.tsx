import type { Metadata } from 'next'
import { requireStaff } from '@/lib/admin/auth'
import { getTodayQueue } from '@/lib/admin/today-queue'
import { TodayList } from '@/components/admin/TodayList'
import { MarkStepDone } from '@/components/admin/MarkStepDone'

export const metadata: Metadata = { title: 'Today · Admin · SentinelX' }

export default async function AdminTodayPage() {
  const ctx = await requireStaff()
  const today = await getTodayQueue(ctx.isAdmin ? 'admin' : 'moderator').catch((error) => {
    console.error('[today] could not load', error)
    return null
  })

  return (
    <section className="max-w-2xl">
      <h2 className="mb-4 text-base font-bold text-white">Today</h2>
      {today ? (
        <TodayList items={today.items} nextClosing={today.nextClosing} renderAction={(item) => <MarkStepDone item={item} />} />
      ) : (
        <p className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">Could not load the queue. Refresh to try again.</p>
      )}
    </section>
  )
}
