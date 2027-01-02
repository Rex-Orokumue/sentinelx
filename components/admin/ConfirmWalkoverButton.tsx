'use client'
import { useFormState } from 'react-dom'
import { confirmWalkoverProposal } from '@/lib/matches/walkover-actions'
import type { NoShowState } from '@/lib/matches/noshow-actions'
import { describeProposal, type ProposalReason, type ProposalSide } from '@/lib/matches/walkover-proposal'
import { SubmitButton } from '@/components/ui/submit-button'

export function ConfirmWalkoverButton({
  matchId,
  side,
  reason,
  nameA,
  nameB,
}: {
  matchId: string
  side: ProposalSide
  reason: ProposalReason
  nameA: string
  nameB: string
}) {
  const [state, action] = useFormState<NoShowState, FormData>(confirmWalkoverProposal, undefined)
  if (state?.success) return <p className="text-sm font-semibold text-emerald-400">✓ Confirmed.</p>
  const oneTap = reason !== 'both_present_no_result'
  return (
    <form action={action} className="space-y-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
      <input type="hidden" name="id" value={matchId} />
      <p className="text-sm text-amber-200">{describeProposal({ side, reason, nameA, nameB })}</p>
      {!oneTap && <p className="text-xs text-slate-400">No walkover proposed. Find out what happened first.</p>}
      {state?.error && <p className="text-xs text-red-400">{state.error}</p>}
      {oneTap && (
        <SubmitButton pendingLabel="Confirming…" className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-bold text-white">
          {side === 'none' ? 'Confirm mutual no-show' : `Confirm walkover to ${side === 'a' ? nameA : nameB} (1–0)`}
        </SubmitButton>
      )}
    </form>
  )
}
