'use client'
import { useState } from 'react'
import { useFormState } from 'react-dom'
import { setTournamentHidden, type TournamentFormState } from '@/lib/tournaments/admin-actions'
import { SubmitButton } from '@/components/ui/submit-button'

// Deactivate / reactivate. Reactivating is harmless, so it needs no confirmation.
export function HideTournamentButton({
  id,
  title,
  isHidden,
  status,
  paidRegistrations,
}: {
  id: string
  title: string
  isHidden: boolean
  status: string
  paidRegistrations: number
}) {
  const [state, action] = useFormState<TournamentFormState, FormData>(setTournamentHidden, undefined)
  const [confirming, setConfirming] = useState(false)
  const live = ['registration_open', 'registration_closed', 'active'].includes(status)

  if (isHidden) {
    return (
      <form action={action} className="flex flex-col gap-1">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="hidden" value="false" />
        <SubmitButton
          pendingLabel="Reactivating…"
          className="rounded-lg border border-emerald-500/40 px-3 py-1.5 text-xs font-bold text-emerald-400 hover:bg-emerald-500/10"
        >
          Reactivate
        </SubmitButton>
        {state?.error && <p className="text-xs text-red-400">{state.error}</p>}
      </form>
    )
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="rounded-lg border border-amber-500/40 px-3 py-1.5 text-xs font-bold text-amber-400 hover:bg-amber-500/10"
      >
        Deactivate
      </button>
    )
  }

  return (
    <form action={action} className="flex w-full flex-col gap-2 sm:w-auto sm:max-w-sm">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="hidden" value="true" />
      <p className="text-xs font-semibold text-amber-400">
        Deactivate {title}? It will disappear from the tournament list, home page, rankings and the totals. Nothing is
        deleted and no money, SX Score or coins change. You can reactivate it any time.
      </p>
      {live && (
        <p className="text-xs font-semibold text-red-400">
          This cup is still {status.replace(/_/g, ' ')}
          {paidRegistrations > 0 ? ` with ${paidRegistrations} paid entr${paidRegistrations === 1 ? 'y' : 'ies'}` : ''}.
          Players with the link can still open it. Use Cancel tournament if you want to stop it.
        </p>
      )}
      <div className="flex gap-2">
        <SubmitButton
          pendingLabel="Deactivating…"
          className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-500"
        >
          Yes, deactivate
        </SubmitButton>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-300 hover:border-slate-500"
        >
          Keep it visible
        </button>
      </div>
      {state?.error && <p className="text-xs text-red-400">{state.error}</p>}
    </form>
  )
}
