// Fire-and-forget growth beacon. Imports only types from ./events, so the server
// validation (and zod) stays out of the browser bundle.
import type { EventName, EventProps } from './events'

const COOKIE = 'sx_aid'
const COOKIE_SECONDS = 180 * 24 * 60 * 60

function anonId(): string {
  const existing = document.cookie.match(/(?:^|;\s*)sx_aid=([A-Za-z0-9_-]{8,64})/)?.[1]
  if (existing) return existing
  // randomUUID is missing on old phones and on plain http.
  const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
  const secure = location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${COOKIE}=${id}; Max-Age=${COOKIE_SECONDS}; Path=/; SameSite=Lax${secure}`
  return id
}

export function trackEvent(name: EventName, props: EventProps = {}): void {
  if (typeof window === 'undefined' || navigator.doNotTrack === '1') return
  try {
    const body = JSON.stringify({
      name,
      anon_id: anonId(),
      path: location.pathname,
      locale: document.documentElement.lang || undefined,
      props,
    })
    if (!navigator.sendBeacon?.('/api/events', new Blob([body], { type: 'application/json' }))) {
      void fetch('/api/events', { method: 'POST', body, keepalive: true }).catch(() => {})
    }
  } catch {
    // Measurement must never get in a player's way.
  }
}
