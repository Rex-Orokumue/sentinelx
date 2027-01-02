import type { Metadata } from 'next'
import Link from 'next/link'
import { requireStaff } from '@/lib/admin/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCalendar } from '@/lib/admin/calendar-data'
import { formatDate, formatDateTime } from '@/lib/format'

export const metadata: Metadata = { title: 'Calendar · Admin · SentinelX' }

export default async function CalendarPage() {
  await requireStaff()
  const weeks = await getCalendar(createAdminClient(), new Date())

  return (
    <section>
      <h2 className="mb-4 text-base font-bold text-white">Calendar</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {weeks.map((week) => (
          <div key={week.start} className={`rounded-2xl border bg-slate-900 p-4 ${week.gap ? 'border-amber-500/50' : 'border-slate-800'}`}>
            <h3 className="text-xs font-bold uppercase tracking-widest text-slate-500">
              Week of {formatDate(`${week.start}T12:00:00Z`)}
            </h3>
            {week.gap && (
              <p className="mt-2 text-xs text-amber-300">
                No new cup announced. <Link href="/admin/templates" className="underline">Use a template</Link>
              </p>
            )}
            {week.games.map((g) => (
              <div key={g.game} className="mt-3">
                <p className="text-sm font-bold text-white">{g.game}</p>
                <ul className="mt-1 space-y-1">
                  {g.events.map((e) => (
                    <li key={`${e.id}-${e.label}`} className="text-xs text-slate-400">
                      <Link href={`/admin/tournaments/${e.id}/edit`} className="hover:text-white">
                        {formatDateTime(e.at)} · {e.label} · {e.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  )
}
