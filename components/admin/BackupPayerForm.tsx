'use client'
import { useFormState, useFormStatus } from 'react-dom'
import { setBackupPayer, type BackupPayerState } from '@/lib/wallet/settings-actions'

export function BackupPayerForm({ admins, current }: { admins: { id: string; name: string }[]; current: string }) {
  const [state, action] = useFormState<BackupPayerState, FormData>(setBackupPayer, undefined)
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <label htmlFor="backupAdminId" className="block text-sm font-medium text-slate-300">Backup payer</label>
      <p className="text-xs text-slate-500">
        Told to step in when a withdrawal has waited 20 hours. Every admin is alerted at 12 and 20 hours either way.
      </p>
      <select
        id="backupAdminId"
        name="backupAdminId"
        defaultValue={current}
        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
      >
        <option value="">Nobody</option>
        {admins.map((a) => (
          <option key={a.id} value={a.id}>{a.name}</option>
        ))}
      </select>
      {state?.error && <p className="text-sm text-red-400">{state.error}</p>}
      {state?.success && <p className="text-sm text-emerald-400">Saved.</p>}
      <Save />
    </form>
  )
}

function Save() {
  const { pending } = useFormStatus()
  return (
    <button type="submit" disabled={pending} className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-bold text-white hover:bg-violet-500 disabled:opacity-60">
      {pending ? 'Saving…' : 'Save'}
    </button>
  )
}
