'use client'
import { useState } from 'react'
import { useFormState, useFormStatus } from 'react-dom'
import { useTranslations } from 'next-intl'
import { reportOpponent, blockOpponent, type SafetyState } from '@/lib/matches/report-actions'

function Submit({ className, children }: { className: string; children: React.ReactNode }) {
  const { pending } = useFormStatus()
  return (
    <button type="submit" disabled={pending} className={className}>
      {children}
    </button>
  )
}

// Report and block, shown to the two sides of a match.
export function OpponentSafetyControls({ matchId, opponentName }: { matchId: string; opponentName: string }) {
  const t = useTranslations('matchSafety')
  const [open, setOpen] = useState<'report' | 'block' | null>(null)
  const [report, reportAction] = useFormState<SafetyState, FormData>(reportOpponent, undefined)
  const [block, blockAction] = useFormState<SafetyState, FormData>(blockOpponent, undefined)
  const link = 'text-xs font-bold text-slate-500 hover:text-slate-300'

  return (
    <section className="mb-6">
      <div className="flex gap-4">
        <button type="button" className={link} onClick={() => setOpen(open === 'report' ? null : 'report')}>
          {t('report', { opponent: opponentName })}
        </button>
        <button type="button" className={link} onClick={() => setOpen(open === 'block' ? null : 'block')}>
          {t('block', { opponent: opponentName })}
        </button>
      </div>

      {open === 'report' &&
        (report?.success ? (
          <p className="mt-2 text-sm text-emerald-400">{t('reportSent')}</p>
        ) : (
          <form action={reportAction} className="mt-2 space-y-2 rounded-xl border border-slate-800 bg-slate-900 p-3">
            <input type="hidden" name="matchId" value={matchId} />
            <label className="block text-xs text-slate-400">
              {t('reason')}
              <select name="reasonCode" className="mt-1 block w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white">
                {(['harassment', 'spam', 'inappropriate', 'other'] as const).map((r) => (
                  <option key={r} value={r}>{t(`reasons.${r}`)}</option>
                ))}
              </select>
            </label>
            <label className="block text-xs text-slate-400">
              {t('note')}
              <textarea name="note" maxLength={500} rows={3} className="mt-1 block w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
            </label>
            {report?.errorCode && <p role="alert" className="text-sm text-red-400">{t(`errors.${report.errorCode}`)}</p>}
            <Submit className="rounded-lg bg-slate-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{t('sendReport')}</Submit>
          </form>
        ))}

      {open === 'block' &&
        (block?.success ? (
          <p className="mt-2 text-sm text-emerald-400">{t('blocked')}</p>
        ) : (
          <form action={blockAction} className="mt-2 space-y-2 rounded-xl border border-slate-800 bg-slate-900 p-3">
            <input type="hidden" name="matchId" value={matchId} />
            <p className="text-sm text-slate-300">{t('blockExplain')}</p>
            {block?.errorCode && <p role="alert" className="text-sm text-red-400">{t(`errors.${block.errorCode}`)}</p>}
            <Submit className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{t('confirmBlock')}</Submit>
          </form>
        ))}
    </section>
  )
}
