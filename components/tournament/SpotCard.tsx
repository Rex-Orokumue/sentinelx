'use client'
import { useFormState, useFormStatus } from 'react-dom'
import { useTranslations } from 'next-intl'
import { acceptSpot, type SpotState } from '@/lib/tournaments/waitlist-offer-actions'
import { PLATFORM_TIMEZONE } from '@/lib/time/zone'

function Accept({ label }: { label: string }) {
  const { pending } = useFormStatus()
  return (
    <button type="submit" disabled={pending} className="w-full rounded-lg bg-emerald-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-60">
      {label}
    </button>
  )
}

type Props = { registrationId: string; title: string; position: number; offerExpiresAt: string | null }

// A waitlisted player's place in the queue, or the spot being held for them.
export function SpotCard({ registrationId, title, position, offerExpiresAt }: Props) {
  const t = useTranslations('waitlistSpot')
  const [state, action] = useFormState<SpotState, FormData>(acceptSpot, undefined)
  if (state?.success) {
    return <p className="mb-6 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm font-semibold text-emerald-400">{t('accepted')}</p>
  }
  if (!offerExpiresAt) {
    return (
      <p className="mb-6 rounded-2xl border border-slate-800 bg-slate-900 p-4 text-sm text-slate-300">
        {t('position', { position, tournament: title })}
      </p>
    )
  }
  const when = new Date(offerExpiresAt).toLocaleString('en-GB', {
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: PLATFORM_TIMEZONE,
  })
  return (
    <form action={action} className="mb-6 space-y-3 rounded-2xl border border-emerald-500/50 bg-emerald-950/30 p-4">
      <input type="hidden" name="registrationId" value={registrationId} />
      <p className="text-base font-bold text-white">{t('title', { tournament: title })}</p>
      <p className="text-sm text-slate-300">{t('body', { when })}</p>
      {state?.errorCode && <p role="alert" className="text-sm text-red-400">{t('error')}</p>}
      <Accept label={t('accept')} />
    </form>
  )
}
