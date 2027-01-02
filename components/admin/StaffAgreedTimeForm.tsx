'use client'
import { useFormState, useFormStatus } from 'react-dom'
import { staffSetAgreedAt, type StaffTimeState } from '@/lib/matches/scheduling-actions'
import { toDateTimeLocal } from '@/lib/format'

function SaveButton() {
  const { pending } = useFormStatus()
  return (
    <button type="submit" disabled={pending} className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-60">
      Save time
    </button>
  )
}

// For when two players arranged a time elsewhere, or cannot agree one.
export function StaffAgreedTimeForm({ matchId, agreedAt }: { matchId: string; agreedAt: string | null }) {
  const [state, action] = useFormState<StaffTimeState, FormData>(staffSetAgreedAt, undefined)
  const input = 'mt-1 block w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white'
  return (
    <form action={action} className="mb-6 space-y-2 rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <h3 className="text-[11px] font-bold uppercase tracking-widest text-slate-500">Agreed kick-off</h3>
      <input type="hidden" name="matchId" value={matchId} />
      <label className="block text-xs text-slate-400">
        Date and time (WAT). Leave empty to clear it.
        <input type="datetime-local" name="agreedAt" defaultValue={agreedAt ? toDateTimeLocal(agreedAt) : ''} className={input} />
      </label>
      <label className="block text-xs text-slate-400">
        Note (why you are setting it)
        <input name="note" required maxLength={500} className={input} />
      </label>
      {state?.error && <p className="text-xs text-red-400">{state.error}</p>}
      {state?.success && <p className="text-xs text-emerald-400">Saved.</p>}
      <SaveButton />
    </form>
  )
}
