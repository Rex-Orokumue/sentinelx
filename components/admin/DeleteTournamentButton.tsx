'use client'
import { useState } from 'react'
import { useFormState } from 'react-dom'
import { deleteTournament, type TournamentFormState } from '@/lib/tournaments/admin-actions'
import { SubmitButton } from '@/components/ui/submit-button'

// Only rendered for cups with no entries; the server action checks again.
export function DeleteTournamentButton({ id, title }: { id: string; title: string }) {
  const [state, action] = useFormState<TournamentFormState, FormData>(deleteTournament, undefined)
  const [confirming, setConfirming] = useState(false)

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="rounded-lg border border-red-500/40 px-3 py-1.5 text-xs font-bold text-red-400 hover:bg-red-500/10"
      >
        Delete
      </button>
    )
  }
  return (
    <form action={action} className="flex w-full flex-col gap-2 sm:w-auto sm:max-w-sm">
      <input type="hidden" name="id" value={id} />
      <p className="text-xs font-semibold text-red-400">
        Delete {title} for good? Nobody has entered it, so no payments or results are lost. This cannot be undone.
      </p>
      <div className="flex gap-2">
        <SubmitButton
          pendingLabel="Deleting…"
          className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-500"
        >
          Yes, delete
        </SubmitButton>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-300 hover:border-slate-500"
        >
          Keep it
        </button>
      </div>
      {state?.error && <p className="text-xs text-red-400">{state.error}</p>}
    </form>
  )
}
