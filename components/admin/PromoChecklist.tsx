import { formatDateTime } from '@/lib/format'
import { promoStepLabel } from '@/lib/tournaments/promo-schedule'

export function PromoChecklist({
  tournamentId,
  steps,
  now,
  toggle,
}: {
  tournamentId: string
  steps: { step_key: string; due_at: string; done_at: string | null }[]
  now: Date
  toggle: (formData: FormData) => Promise<void>
}) {
  return (
    <ul className="space-y-2">
      {steps.map((s) => {
        const done = !!s.done_at
        const overdue = !done && Date.parse(s.due_at) < now.getTime()
        const label = promoStepLabel(s.step_key)
        return (
          <li key={s.step_key} className="rounded-2xl border border-slate-800 bg-slate-900 p-3">
            <form action={toggle} className="flex items-center gap-3">
              <input type="hidden" name="tournamentId" value={tournamentId} />
              <input type="hidden" name="stepKey" value={s.step_key} />
              <input type="hidden" name="done" value={done ? 'false' : 'true'} />
              <button
                type="submit"
                aria-pressed={done}
                aria-label={done ? `Untick ${label}` : `Tick ${label}`}
                className={`h-7 w-7 shrink-0 rounded-md border text-sm ${done ? 'border-emerald-500 bg-emerald-600 text-white' : 'border-slate-600 text-transparent'}`}
              >
                ✓
              </button>
              <span className="min-w-0 flex-1">
                <span className={`block text-sm ${done ? 'text-slate-500 line-through' : 'text-white'}`}>{label}</span>
                <span className={`block text-xs ${overdue ? 'text-red-400' : 'text-slate-500'}`}>
                  {overdue ? 'Overdue — was due ' : 'Due '}
                  {formatDateTime(s.due_at)}
                </span>
              </span>
            </form>
          </li>
        )
      })}
    </ul>
  )
}
