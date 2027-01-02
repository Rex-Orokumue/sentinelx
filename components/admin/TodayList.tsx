import Link from 'next/link'
import { formatDateTime } from '@/lib/format'
import type { Severity, TodayItem } from '@/lib/admin/today'
import type { TodayQueue } from '@/lib/admin/today-queue'

const STYLE: Record<Severity, { card: string; chip: string; label: string | null }> = {
  overdue: { card: 'border-red-500/50', chip: 'bg-red-500/15 text-red-300', label: 'Overdue' },
  due_soon: { card: 'border-amber-500/50', chip: 'bg-amber-500/15 text-amber-300', label: 'Do now' },
  normal: { card: 'border-slate-800', chip: '', label: null },
}

export function TodayList({
  items,
  nextClosing,
  renderAction,
}: {
  items: TodayItem[]
  nextClosing: TodayQueue['nextClosing']
  renderAction?: (item: TodayItem) => React.ReactNode
}) {
  if (items.length === 0) {
    return (
      <p className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6 text-center text-sm text-slate-400">
        Nothing needs doing.
        {nextClosing && ` Next: ${nextClosing.title} closes ${formatDateTime(nextClosing.registrationEnd)}.`}
      </p>
    )
  }
  return (
    <ul className="space-y-2">
      {items.map((item, i) => {
        const style = STYLE[item.severity]
        return (
          <li key={`${item.kind}-${item.href}-${i}`} className={`flex items-center gap-3 rounded-2xl border bg-slate-900 p-4 ${style.card}`}>
            <Link href={item.href} className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-sm font-bold text-white">
                <span className="truncate">{item.title}</span>
                {style.label && (
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wide ${style.chip}`}>
                    {style.label}
                  </span>
                )}
              </p>
              <p className="truncate text-xs text-slate-400">{item.subtitle}</p>
              <p className="mt-1 text-[11px] text-slate-500">{item.ageLabel} old</p>
            </Link>
            {item.action && renderAction?.(item)}
          </li>
        )
      })}
    </ul>
  )
}
