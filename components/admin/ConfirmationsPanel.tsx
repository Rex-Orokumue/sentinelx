'use client'
import { useFormState } from 'react-dom'
import { staffConfirmEntry, staffReleaseEntry, type StaffEntryState } from '@/lib/tournaments/confirm-actions'
import { SubmitButton } from '@/components/ui/submit-button'
import { formatDateTime } from '@/lib/format'

export type ConfirmationRow = { id: string; name: string; requestedAt: string | null; confirmedAt: string | null }

function Entry({ row, isAdmin }: { row: ConfirmationRow; isAdmin: boolean }) {
  const [confirmed, confirm] = useFormState<StaffEntryState, FormData>(staffConfirmEntry, undefined)
  const [released, release] = useFormState<StaffEntryState, FormData>(staffReleaseEntry, undefined)
  const status = row.confirmedAt
    ? 'Confirmed'
    : row.requestedAt
      ? `Asked ${formatDateTime(row.requestedAt)}, no answer`
      : 'Not asked yet'
  const note = 'min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white'
  return (
    <li className="space-y-2 rounded-xl border border-slate-800 p-3">
      <p className="text-sm text-white">
        {row.name} <span className={row.confirmedAt ? 'text-emerald-400' : 'text-slate-500'}>· {status}</span>
      </p>
      {!row.confirmedAt && (
        <form action={confirm} className="flex gap-2">
          <input type="hidden" name="registrationId" value={row.id} />
          <input name="note" required maxLength={400} placeholder="Note" aria-label="Note for confirming" className={note} />
          <SubmitButton pendingLabel="Saving…" className="rounded-lg border border-emerald-600/50 px-3 py-2 text-xs font-bold text-emerald-400">
            Confirm
          </SubmitButton>
        </form>
      )}
      {isAdmin && (
        <form action={release} className="flex gap-2">
          <input type="hidden" name="registrationId" value={row.id} />
          <input name="note" required maxLength={400} placeholder="Note" aria-label="Note for releasing" className={note} />
          <SubmitButton pendingLabel="Releasing…" className="rounded-lg border border-red-500/40 px-3 py-2 text-xs font-bold text-red-400">
            Release and refund
          </SubmitButton>
        </form>
      )}
      {(confirmed?.error || released?.error) && <p className="text-xs text-red-400">{confirmed?.error ?? released?.error}</p>}
    </li>
  )
}

export function ConfirmationsPanel({ rows, isAdmin }: { rows: ConfirmationRow[]; isAdmin: boolean }) {
  const waiting = rows.filter((r) => !r.confirmedAt).length
  return (
    <details className="mb-6 rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <summary className="cursor-pointer text-sm font-bold text-white">
        Confirmations · {rows.length - waiting} confirmed, {waiting} waiting
      </summary>
      <ul className="mt-3 space-y-2">
        {rows.map((r) => (
          <Entry key={r.id} row={r} isAdmin={isAdmin} />
        ))}
      </ul>
    </details>
  )
}
