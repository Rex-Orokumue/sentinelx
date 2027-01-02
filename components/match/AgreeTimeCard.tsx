'use client'
import { useState } from 'react'
import { useFormState, useFormStatus } from 'react-dom'
import { useTranslations } from 'next-intl'
import {
  proposeMatchTimes,
  respondToMatchTime,
  withdrawMatchTimes,
  type SchedulingState,
} from '@/lib/matches/scheduling-actions'
import type { SchedulingView } from '@/lib/matches/scheduling'

export interface AgreeTimeCardProps {
  matchId: string
  opponentName: string
  view: SchedulingView
  // False for a squad member who is not the captain.
  canAct: boolean
  limitReached: boolean
  // Times are formatted on the server, in WAT, so the markup cannot differ on hydration.
  agreedLabel: string | null
  suggestions: { value: string; label: string }[]
  pending: { id: string; label: string }[]
  customMin: string
  customMax: string
  // Set only once a time is agreed and neither side has blocked the other.
  whatsappUrl?: string | null
}

const PRIMARY = 'w-full rounded-xl bg-violet-600 px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-violet-500 disabled:opacity-60'
const SECONDARY = 'w-full rounded-xl border border-slate-700 px-5 py-3 text-sm font-bold text-slate-300 transition-colors hover:bg-slate-800 disabled:opacity-60'

function Submit({ className, children }: { className: string; children: React.ReactNode }) {
  const { pending } = useFormStatus()
  return (
    <button type="submit" disabled={pending} className={className}>
      {children}
    </button>
  )
}

function ErrorLine({ state }: { state: SchedulingState }) {
  const t = useTranslations('matchScheduling.errors')
  if (!state?.errorCode) return null
  return (
    <p role="alert" className="mb-2 text-sm text-red-400">
      {t(state.errorCode)}
    </p>
  )
}

function ProposeForm(props: AgreeTimeCardProps) {
  const t = useTranslations('matchScheduling')
  const [state, action] = useFormState<SchedulingState, FormData>(proposeMatchTimes, undefined)
  return (
    <form action={action} className="mt-3">
      <input type="hidden" name="matchId" value={props.matchId} />
      {props.suggestions.length > 0 && (
        <>
          <p className="mb-2 text-xs text-slate-400">{t('suggestIntro')}</p>
          <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {props.suggestions.map((s) => (
              <label key={s.value} className="cursor-pointer">
                <input type="checkbox" name="slot" value={s.value} className="peer sr-only" />
                <span className="block rounded-xl border border-slate-700 px-3 py-3 text-center text-sm font-bold text-slate-300 peer-checked:border-violet-500 peer-checked:bg-violet-600 peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-violet-400">
                  {s.label}
                </span>
              </label>
            ))}
          </div>
        </>
      )}
      <label className="mb-3 block text-xs text-slate-400">
        {t('custom')}
        <input
          type="datetime-local"
          name="customSlot"
          min={props.customMin}
          max={props.customMax}
          className="mt-1 block w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white"
        />
      </label>
      <ErrorLine state={state} />
      <Submit className={PRIMARY}>{t('send', { opponent: props.opponentName })}</Submit>
    </form>
  )
}

function Received(props: AgreeTimeCardProps) {
  const t = useTranslations('matchScheduling')
  const [state, action] = useFormState<SchedulingState, FormData>(respondToMatchTime, undefined)
  const hidden = (proposalId: string, choice: 'accept' | 'decline') => (
    <>
      <input type="hidden" name="matchId" value={props.matchId} />
      <input type="hidden" name="proposalId" value={proposalId} />
      <input type="hidden" name="action" value={choice} />
    </>
  )
  return (
    <div className="mt-3 space-y-2">
      <p className="text-sm text-slate-300">{t('received', { opponent: props.opponentName })}</p>
      <ErrorLine state={state} />
      {props.pending.map((p) =>
        props.canAct ? (
          <form key={p.id} action={action}>
            {hidden(p.id, 'accept')}
            <Submit className={PRIMARY}>
              {t('accept')} {p.label}
            </Submit>
          </form>
        ) : (
          <p key={p.id} className="text-sm font-bold text-white">{p.label}</p>
        ),
      )}
      {props.canAct && props.pending[0] && (
        <form action={action}>
          {hidden(props.pending[0].id, 'decline')}
          <Submit className={SECONDARY}>{t('decline')}</Submit>
        </form>
      )}
    </div>
  )
}

function Waiting(props: AgreeTimeCardProps) {
  const t = useTranslations('matchScheduling')
  const [state, action] = useFormState<SchedulingState, FormData>(withdrawMatchTimes, undefined)
  return (
    <div className="mt-3">
      <p className="text-sm text-slate-300">{t('waiting', { opponent: props.opponentName })}</p>
      <ul className="my-2 space-y-1">
        {props.pending.map((p) => (
          <li key={p.id} className="text-sm font-bold text-white">{p.label}</li>
        ))}
      </ul>
      {props.canAct && (
        <form action={action}>
          <input type="hidden" name="matchId" value={props.matchId} />
          <ErrorLine state={state} />
          <Submit className={SECONDARY}>{t('withdraw')}</Submit>
        </form>
      )}
    </div>
  )
}

export function AgreeTimeCard(props: AgreeTimeCardProps) {
  const t = useTranslations('matchScheduling')
  const safety = useTranslations('matchSafety')
  const [changing, setChanging] = useState(false)
  const { view, canAct, limitReached, agreedLabel } = props
  const mayPropose = canAct && !limitReached && (view === 'none' || (view === 'agreed' && changing))

  return (
    <section className="mb-6 rounded-2xl border border-slate-800 bg-slate-900 p-5">
      <h3 className="text-sm font-bold text-white">{t('title')}</h3>
      {agreedLabel && <p className="mt-2 text-lg font-black text-emerald-400">{t('agreed', { when: agreedLabel })}</p>}
      {agreedLabel && props.whatsappUrl && (
        <div className="mt-2">
          <p className="text-[11px] text-slate-500">{safety('consent')}</p>
          <a
            href={props.whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-flex rounded-lg border border-[#25D366]/30 px-3 py-1.5 text-xs font-bold text-[#25D366] hover:bg-[#25D366]/10"
          >
            WhatsApp {props.opponentName}
          </a>
        </div>
      )}
      {view === 'locked' && <p className="mt-1 text-xs text-slate-500">{t('locked')}</p>}
      {view === 'received' && <Received {...props} />}
      {view === 'waiting' && <Waiting {...props} />}
      {view === 'agreed' && canAct && !changing && !limitReached && (
        <button type="button" onClick={() => setChanging(true)} className="mt-2 text-sm font-bold text-violet-400 hover:text-violet-300">
          {t('change')}
        </button>
      )}
      {mayPropose && <ProposeForm {...props} />}
      {canAct && limitReached && view === 'none' && <p className="mt-2 text-sm text-slate-400">{t('limit')}</p>}
      {!canAct && view !== 'locked' && <p className="mt-2 text-xs text-slate-500">{t('captainOnly')}</p>}
    </section>
  )
}
