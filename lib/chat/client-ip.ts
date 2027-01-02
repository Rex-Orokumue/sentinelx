// The address used for chat rate limits. Only the last X-Forwarded-For entry is added by our own
// proxy; anything before it, and X-Real-IP, is whatever the caller chose to send.
export function clientIp(headers: Headers): string | null {
  return headers.get('x-forwarded-for')?.split(',').pop()?.trim() || null
}
