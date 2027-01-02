import { SideBadge } from './SideBadge'
import type { SideTotals } from '@/lib/tournaments/side-totals'

// The legend for the side badges, plus each side's combined points once there
// are confirmed results.
export function SideTotalsBanner({
  names,
  totals,
}: {
  names: { a: string; b: string }
  totals: SideTotals | null
}) {
  return (
    <div className="mb-6 grid grid-cols-2 gap-3 rounded-2xl border border-slate-800 bg-slate-900 px-4 py-3 text-center">
      {(['a', 'b'] as const).map((side) => (
        <div key={side} className="min-w-0">
          <p className="flex items-center justify-center gap-1.5 text-xs font-bold text-slate-300">
            <SideBadge side={side} sideName={names[side]} />
            <span aria-hidden="true" className="truncate">
              {names[side]}
            </span>
          </p>
          {totals && (
            <p className="mt-1 text-2xl font-black text-white">
              <span data-total={side}>{totals[side]}</span> <span className="text-xs font-bold text-slate-500">pts</span>
            </p>
          )}
        </div>
      ))}
    </div>
  )
}
