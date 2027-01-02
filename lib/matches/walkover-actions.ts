'use server'
import { requireStaff } from '@/lib/admin/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { declareNoShowWinner, markBothNoShow, type NoShowState } from './noshow-actions'
import { walkoverEvidence } from './walkover-sweep'
import { describeProposal } from './walkover-proposal'

// One tap on the sweep's suggestion. The result is written by the existing
// no-show actions, so scoring, penalties and advancement are unchanged.
export async function confirmWalkoverProposal(_prev: NoShowState, formData: FormData): Promise<NoShowState> {
  await requireStaff()
  const id = String(formData.get('id') ?? '')
  const found = (await walkoverEvidence(createAdminClient(), [id])).get(id)
  if (!found?.proposal || !found.row.walkover_proposed_side) {
    return { error: 'There is no proposal on this match any more.' }
  }
  const { proposal, row, nameA, nameB } = found
  if (proposal.side !== row.walkover_proposed_side || proposal.reason !== row.walkover_proposed_reason) {
    return { error: 'The evidence has changed since this was proposed. Open the match and decide there.' }
  }
  if (proposal.reason === 'both_present_no_result') {
    return { error: 'Both sides turned up. Find out what happened, then use the forms on the match page.' }
  }

  const fd = new FormData()
  fd.set('id', id)
  fd.set('reason', `Confirmed proposal: ${describeProposal({ ...proposal, nameA, nameB, agreedAt: row.agreed_at })}`)
  if (proposal.side === 'none') return markBothNoShow(undefined, fd)
  const winnerId = proposal.side === 'a' ? (row.player_a_id ?? row.team_a_id) : (row.player_b_id ?? row.team_b_id)
  fd.set('winnerId', winnerId ?? '')
  return declareNoShowWinner(undefined, fd)
}
