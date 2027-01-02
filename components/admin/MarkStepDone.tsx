import { setPromoStep } from '@/lib/tournaments/promo-actions'
import type { TodayItem } from '@/lib/admin/today'

export function MarkStepDone({ item }: { item: TodayItem }) {
  if (item.action?.type !== 'mark_promo_step') return null
  return (
    <form action={setPromoStep}>
      <input type="hidden" name="tournamentId" value={item.action.tournamentId} />
      <input type="hidden" name="stepKey" value={item.action.stepKey} />
      <input type="hidden" name="done" value="true" />
      <button type="submit" className="shrink-0 rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold text-slate-200 hover:border-emerald-500">
        Done
      </button>
    </form>
  )
}
