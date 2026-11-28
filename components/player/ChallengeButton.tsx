'use client'
import { useState } from 'react'
import { useFormState, useFormStatus } from 'react-dom'
import { sendChallenge, type FriendlyActionState } from '@/lib/friendly-matches/actions'
import { ActionForm } from '@/components/ui/action-form'

function SendChallengeButton({ showStake }: { showStake: boolean }) {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-lg bg-violet-600 px-3 py-2 text-xs font-bold text-white hover:bg-violet-500 disabled:cursor-wait disabled:opacity-60"
    >
      {pending ? 'Sending…' : showStake ? 'Send staked challenge' : 'Challenge to a friendly'}
    </button>
  )
}

export function ChallengeButton({ opponentId }: { opponentId: string }) {
  const [showStake, setShowStake] = useState(false)
  const [state, action] = useFormState<FriendlyActionState, FormData>(sendChallenge, undefined)

  if (state?.success) return <p className="text-sm text-emerald-400">Challenge sent.</p>

  return (
    <ActionForm action={action} className="space-y-2">
      <input type="hidden" name="opponentId" value={opponentId} />
      <input
        name="gameCode"
        type="text"
        maxLength={100}
        placeholder="Game code (optional)"
        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-violet-500 focus:outline-none"
      />
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-1.5 text-xs text-slate-400">
          <input type="checkbox" checked={showStake} onChange={(e) => setShowStake(e.target.checked)} />
          Add a stake
        </label>
      </div>
      {showStake && (
        <>
          <input
            name="stakeAmount"
            type="number"
            min={1}
            placeholder="Stake amount"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-violet-500 focus:outline-none"
          />
          <div className="flex gap-4 text-xs text-slate-400">
            <label className="flex items-center gap-1.5">
              <input type="radio" name="stakeCurrency" value="coins" defaultChecked /> 🪙 Coins
            </label>
            <label className="flex items-center gap-1.5">
              <input type="radio" name="stakeCurrency" value="naira" /> ₦ Naira
            </label>
          </div>
        </>
      )}
      <SendChallengeButton showStake={showStake} />
      {state?.error && <p className="text-xs text-red-400">{state.error}</p>}
    </ActionForm>
  )
}
