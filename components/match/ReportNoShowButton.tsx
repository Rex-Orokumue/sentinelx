'use client'
import { useState } from 'react'
import { useFormState, useFormStatus } from 'react-dom'
import { useTranslations } from 'next-intl'
import { reportNoShow, respondToNoShowReport, type NoShowActionState } from '@/lib/matches/report-noshow-actions'
import { PLATFORM_TIMEZONE } from '@/lib/time/zone'

function Submit({ className, children }: { className: string; children: React.ReactNode }) {
  const { pending } = useFormStatus()
  return (
    <button type="submit" disabled={pending} className={className}>
      {children}
    </button>
  )
}

type Props = {
  matchId: string
  canReport: boolean
  alreadyReported: boolean
  reportedMe: 'unanswered' | 'answered' | null
  /** First instant after the round. */
  deadline: string | null
}

// The play-by line, the report button and the reported player's reply.
export function ReportNoShowButton({ matchId, canReport, alreadyReported, reportedMe, deadline }: Props) {
  const t = useTranslations('noShow')
  const [confirming, setConfirming] = useState(false)
  const [report, reportAction] = useFormState<NoShowActionState, FormData>(reportNoShow, undefined)
  const [reply, replyAction] = useFormState<NoShowActionState, FormData>(respondToNoShowReport, undefined)
  if (!deadline && !canReport && !alreadyReported && !reportedMe) return null

  const when = deadline
    ? new Date(new Date(deadline).getTime() - 60_000).toLocaleString('en-GB', {
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: PLATFORM_TIMEZONE,
      })
    : null

  return (
    <section className="mb-6 space-y-3">
      {when && <p className="text-xs font-bold text-slate-400">{t('playBy', { when })}</p>}

      {reportedMe === 'unanswered' && !reply?.success && (
        <form action={replyAction} className="space-y-2 rounded-xl border border-amber-700/60 bg-amber-950/30 p-3">
          <p className="text-sm font-bold text-amber-300">{t('reportedTitle')}</p>
          <p className="text-xs text-slate-300">{t('reportedBody')}</p>
          <input type="hidden" name="matchId" value={matchId} />
          <label className="block text-xs text-slate-400">
            {t('reply')}
            <textarea
              name="note"
              required
              maxLength={300}
              rows={3}
              className="mt-1 block w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </label>
          {reply?.errorCode && <p role="alert" className="text-sm text-red-400">{t('error')}</p>}
          <Submit className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{t('sendReply')}</Submit>
        </form>
      )}
      {(reportedMe === 'answered' || reply?.success) && <p className="text-sm text-emerald-400">{t('replySent')}</p>}

      {(alreadyReported || report?.success) && <p className="text-sm text-emerald-400">{t('reported')}</p>}
      {canReport && !report?.success && !confirming && (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-bold text-slate-200"
        >
          {t('report')}
        </button>
      )}
      {canReport && !report?.success && confirming && (
        <form action={reportAction} className="space-y-2 rounded-xl border border-slate-800 bg-slate-900 p-3">
          <p className="text-sm text-slate-300">{t('confirmText')}</p>
          <input type="hidden" name="matchId" value={matchId} />
          {report?.errorCode && <p role="alert" className="text-sm text-red-400">{t('error')}</p>}
          <Submit className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{t('confirm')}</Submit>
        </form>
      )}
    </section>
  )
}
