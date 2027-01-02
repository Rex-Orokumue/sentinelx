import { PLATFORM_TIMEZONE } from '@/lib/time/zone'
import type { CheckInErrorCode } from './check-in-service'

// One set of words for the web action and the mobile endpoint.
const MESSAGE: Record<CheckInErrorCode, string> = {
  match_not_found: 'Match not found.',
  not_participant: "You're not playing in this match.",
  not_match_day: "You can check in once it's match day.",
  check_in_closed: 'This match is no longer open for check-in.',
  check_in_failed: 'Could not check you in. Please try again.',
  check_in_too_early: "Check-in isn't open yet.",
  check_in_window_closed: 'Check-in has closed for the agreed time. Contact an admin.',
}

export function checkInMessage(code: CheckInErrorCode, opensAt?: string): string {
  if (code === 'check_in_too_early' && opensAt) {
    const time = new Date(opensAt).toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: PLATFORM_TIMEZONE,
    })
    return `Check-in opens at ${time} WAT.`
  }
  return MESSAGE[code]
}
