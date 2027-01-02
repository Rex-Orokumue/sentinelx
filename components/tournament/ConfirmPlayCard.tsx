'use client'
import { useFormState, useFormStatus } from 'react-dom'
import { useTranslations } from 'next-intl'
import { confirmMySpot, type ConfirmState } from '@/lib/tournaments/confirm-actions'
import { PLATFORM_TIMEZONE } from '@/lib/time/zone'

function ImIn({ label }: { label: string }) {
  const { pending } = useFormStatus()
  return (
    <button type="submit" disabled={pending} className="w-full rounded-lg bg-emerald-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-60">
      {label}
    </button>
  )
}

export function ConfirmPlayCard({ registrationId, title, answerBy }: { registrationId: string; title: string; answerBy: string }) {
  const t = useTranslations('confirmPlay')
  const [state, action] = useFormState<ConfirmState, FormData>(confirmMySpot, undefined)
  const when = new Date(answerBy).toLocaleString('en-GB', {
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: PLATFORM_TIMEZONE,
  })
  if (state?.success) {
    return <p className="mb-6 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm font-semibold text-emerald-400">{t('done')}</p>
  }
  return (
    <form action={action} className="mb-6 space-y-3 rounded-2xl border border-amber-500/50 bg-amber-950/30 p-4">
      <input type="hidden" name="registrationId" value={registrationId} />
      <p className="text-base font-bold text-white">{t('title', { tournament: title })}</p>
      <p className="text-sm text-slate-300">{t('body', { when })}</p>
      {state?.errorCode && <p role="alert" className="text-sm text-red-400">{t('error')}</p>}
      <ImIn label={t('confirm')} />
    </form>
  )
}
