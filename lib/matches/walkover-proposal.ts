import { PLATFORM_TIMEZONE } from '@/lib/time/zone'

// Pure: what the sweep suggests once a fixture's deadline has passed. A proposal
// only; an admin confirms it.
export type ProposalSide = 'a' | 'b' | 'none'
export type ProposalReason = 'sole_check_in' | 'report_unanswered' | 'no_check_ins' | 'both_present_no_result'

export interface WalkoverProposal {
  side: ProposalSide
  reason: ProposalReason
}

export function deriveWalkoverProposal(args: {
  status: string
  hasSubmission: boolean
  checkedInA: boolean
  checkedInB: boolean
  reports: { reportedSide: 'a' | 'b'; respondedAt: string | null }[]
}): WalkoverProposal | null {
  if ((args.status !== 'scheduled' && args.status !== 'live') || args.hasSubmission) return null
  if (args.checkedInA && args.checkedInB) return { side: 'none', reason: 'both_present_no_result' }
  if (args.checkedInA) return { side: 'a', reason: 'sole_check_in' }
  if (args.checkedInB) return { side: 'b', reason: 'sole_check_in' }

  // Nobody checked in. An unanswered report decides it, unless both sides filed one.
  const open = new Set(args.reports.filter((r) => !r.respondedAt).map((r) => r.reportedSide))
  if (open.size === 1) return { side: open.has('a') ? 'b' : 'a', reason: 'report_unanswered' }
  return { side: 'none', reason: 'no_check_ins' }
}

export function describeProposal(args: WalkoverProposal & { nameA: string; nameB: string; agreedAt?: string | null }): string {
  if (!args.agreedAt) return describeEvidence(args)
  const when = new Date(args.agreedAt).toLocaleString('en-GB', {
    weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: PLATFORM_TIMEZONE,
  })
  return `${describeEvidence(args)} Agreed time: ${when.replace(',', '')} WAT.`
}

function describeEvidence(args: WalkoverProposal & { nameA: string; nameB: string }): string {
  const winner = args.side === 'b' ? args.nameB : args.nameA
  const other = args.side === 'b' ? args.nameA : args.nameB
  switch (args.reason) {
    case 'sole_check_in':
      return `${winner} checked in; ${other} did not.`
    case 'report_unanswered':
      return `${winner} reported ${other}, who did not answer.`
    case 'no_check_ins':
      return `Neither ${args.nameA} nor ${args.nameB} checked in.`
    case 'both_present_no_result':
      return `${args.nameA} and ${args.nameB} both checked in but no result was submitted.`
  }
}
