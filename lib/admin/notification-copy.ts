import { formatNaira } from '@/lib/format'

export type AdminNotificationType =
  | 'exchange_listing_pending'
  | 'result_needs_review'
  | 'result_disputed'
  | 'result_no_submission'
  | 'withdrawal_pending'
  | 'match_report_open'
  | 'noshow_report_open'

export interface AdminNotificationItem {
  type: AdminNotificationType
  title: string
  body: string
  link: string
  createdAt: string
}

const TYPE_LINK: Record<AdminNotificationType, string> = {
  exchange_listing_pending: '/admin/exchange',
  result_needs_review: '/admin/results',
  result_disputed: '/admin/results',
  result_no_submission: '/admin/results',
  withdrawal_pending: '/admin/wallet',
  match_report_open: '/admin/matches',
  noshow_report_open: '/admin/matches',
}

export function exchangeListingNotification(row: {
  title: string
  sellerName: string
  createdAt: string
}): AdminNotificationItem {
  return {
    type: 'exchange_listing_pending',
    title: 'Listing pending review',
    body: `${row.title} — ${row.sellerName}`,
    link: TYPE_LINK.exchange_listing_pending,
    createdAt: row.createdAt,
  }
}

const RESULT_TITLE: Record<'result_needs_review' | 'result_disputed', string> = {
  result_needs_review: 'Result needs review',
  result_disputed: 'Result disputed',
}

export function resultNotification(row: {
  type: 'result_needs_review' | 'result_disputed'
  tournamentTitle: string
  playerAName: string
  playerBName: string
  createdAt: string
}): AdminNotificationItem {
  return {
    type: row.type,
    title: RESULT_TITLE[row.type],
    body: `${row.tournamentTitle} — ${row.playerAName} vs ${row.playerBName}`,
    link: TYPE_LINK[row.type],
    createdAt: row.createdAt,
  }
}

export function noSubmissionNotification(row: {
  tournamentTitle: string
  playerAName: string
  playerBName: string
  createdAt: string
}): AdminNotificationItem {
  return {
    type: 'result_no_submission',
    title: 'No result submitted',
    body: `${row.tournamentTitle} — ${row.playerAName} vs ${row.playerBName}`,
    link: TYPE_LINK.result_no_submission,
    createdAt: row.createdAt,
  }
}

const WITHDRAWAL_TITLE: Record<'withdrawal_pending', string> = {
  withdrawal_pending: 'Withdrawal request',
}

export function withdrawalNotification(row: {
  type: 'withdrawal_pending'
  username: string
  amount: number
  createdAt: string
}): AdminNotificationItem {
  return {
    type: row.type,
    title: WITHDRAWAL_TITLE[row.type],
    body: `${row.username} — ${formatNaira(row.amount)}`,
    link: TYPE_LINK[row.type],
    createdAt: row.createdAt,
  }
}

export function matchReportNotification(row: {
  matchId: string
  reporterName: string
  reportedName: string
  reasonCode: string
  createdAt: string
}): AdminNotificationItem {
  return {
    type: 'match_report_open',
    title: 'Player report',
    body: `${row.reporterName} reported ${row.reportedName} — ${row.reasonCode}`,
    link: `${TYPE_LINK.match_report_open}/${row.matchId}/review`,
    createdAt: row.createdAt,
  }
}

export function noShowReportNotification(row: {
  matchId: string
  reporterName: string
  answered: boolean
  createdAt: string
}): AdminNotificationItem {
  return {
    type: 'noshow_report_open',
    title: 'No-show reported',
    body: `${row.reporterName} says their opponent did not show${row.answered ? ' (reply received)' : ''}`,
    link: `${TYPE_LINK.noshow_report_open}/${row.matchId}/review`,
    createdAt: row.createdAt,
  }
}

export function sortByCreatedAtDesc(items: AdminNotificationItem[]): AdminNotificationItem[] {
  return [...items].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
}

export function countByHref(items: AdminNotificationItem[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const item of items) {
    counts[item.link] = (counts[item.link] ?? 0) + 1
  }
  return counts
}
