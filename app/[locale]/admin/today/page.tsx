import type { Metadata } from 'next'
import { requireStaff } from '@/lib/admin/auth'
import { getTodayQueue } from '@/lib/admin/today-queue'
import { TodayList } from '@/components/admin/TodayList'
import { MarkStepDone } from '@/components/admin/MarkStepDone'

export const metadata: Metadata = { title: 'Today · Admin · SentinelX' }

export default async function AdminTodayPage() {
  const ctx = await requireStaff()
  const { items, nextClosing } = await getTodayQueue(ctx.isAdmin ? 'admin' : 'moderator')

  return (
    <section className="max-w-2xl">
      <h2 className="mb-4 text-base font-bold text-white">Today</h2>
      <TodayList items={items} nextClosing={nextClosing} renderAction={(item) => <MarkStepDone item={item} />} />
    </section>
  )
}
