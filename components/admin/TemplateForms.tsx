'use client'
import { useFormState, useFormStatus } from 'react-dom'
import { saveCupAsTemplate, type TemplateState } from '@/lib/tournaments/template-actions'

export function SaveAsTemplateForm({ tournamentId, defaultName }: { tournamentId: string; defaultName: string }) {
  const [state, action] = useFormState<TemplateState, FormData>(saveCupAsTemplate, undefined)
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="tournamentId" value={tournamentId} />
      <input
        name="name"
        defaultValue={defaultName.slice(0, 80)}
        aria-label="Template name"
        className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
      />
      <SaveButton />
      {state?.error && <p className="w-full text-sm text-red-400">{state.error}</p>}
      {state?.success && <p className="w-full text-sm text-emerald-400">Saved to Templates.</p>}
    </form>
  )
}

function SaveButton() {
  const { pending } = useFormStatus()
  return (
    <button type="submit" disabled={pending} className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold text-slate-200 hover:border-slate-500 disabled:opacity-60">
      {pending ? 'Saving…' : 'Save as template'}
    </button>
  )
}
