'use client'
import { useFormState, useFormStatus } from 'react-dom'
import { resolveMatchReport, type ResolveState } from '@/lib/matches/report-actions'

export interface MatchReportRow {
  id: string
  reporter: string
  reported: string
  reason: string
  note: string | null
  resolvedAt: string | null
  resolutionNote: string | null
}

function ResolveButton() {
  const { pending } = useFormStatus()
  return (
    <button type="submit" disabled={pending} className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-60">
      Mark resolved
    </button>
  )
}

function ResolveForm({ reportId }: { reportId: string }) {
  const [state, action] = useFormState<ResolveState, FormData>(resolveMatchReport, undefined)
  return (
    <form action={action} className="mt-2 space-y-2">
      <input type="hidden" name="reportId" value={reportId} />
      <input
        name="note"
        required
        maxLength={500}
        placeholder="What did you do?"
        className="block w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
      />
      {state?.error && <p className="text-xs text-red-400">{state.error}</p>}
      <ResolveButton />
    </form>
  )
}

export function MatchReportsPanel({ reports }: { reports: MatchReportRow[] }) {
  if (reports.length === 0) return null
  return (
    <div className="mb-6 space-y-2">
      <h3 className="text-[11px] font-bold uppercase tracking-widest text-slate-500">Player reports ({reports.length})</h3>
      {reports.map((r) => (
        <div key={r.id} className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm">
          <p className="font-bold text-amber-300">
            {r.reporter} reported {r.reported} — {r.reason}
          </p>
          {r.note && <p className="mt-1 text-slate-300">{r.note}</p>}
          {r.resolvedAt ? (
            <p className="mt-1 text-xs text-slate-500">Resolved: {r.resolutionNote}</p>
          ) : (
            <ResolveForm reportId={r.id} />
          )}
        </div>
      ))}
    </div>
  )
}
