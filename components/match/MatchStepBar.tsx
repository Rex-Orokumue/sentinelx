'use client'
import { useTranslations } from 'next-intl'
import type { MatchStep } from '@/lib/matches/scheduling'

const STEPS: MatchStep[] = ['agree', 'checkIn', 'play', 'submit']

// Agree time → Check in → Play → Submit result, for the two sides of a match.
export function MatchStepBar({ current }: { current: MatchStep }) {
  const t = useTranslations('matchScheduling.steps')
  const at = STEPS.indexOf(current)
  return (
    <ol className="mb-6 grid grid-cols-4 gap-1.5">
      {STEPS.map((step, i) => (
        <li
          key={step}
          aria-current={i === at ? 'step' : undefined}
          className={`border-t-4 pt-1.5 text-center text-[11px] font-bold leading-tight ${
            i === at ? 'border-violet-500 text-white' : i < at ? 'border-violet-500/40 text-slate-400' : 'border-slate-800 text-slate-600'
          }`}
        >
          {t(step)}
        </li>
      ))}
    </ol>
  )
}
