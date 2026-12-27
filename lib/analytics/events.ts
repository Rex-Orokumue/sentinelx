// What the public events endpoint will accept. Everything not listed here is
// dropped: no personal data may reach analytics_events.
import { z } from 'zod'

export const EVENT_NAMES = [
  'cup_page_view',
  'join_click',
  'signup_start',
  'signup_step',
  'share_click',
  'card_link_visit',
] as const
export type EventName = (typeof EVENT_NAMES)[number]

const PROP_KEYS = [
  'cup_slug',
  'game_slug',
  'src',
  'ref',
  'medium',
  'referrer_host',
  'device_class',
  'step',
] as const
export type EventProps = Partial<Record<(typeof PROP_KEYS)[number], string | number>>

export const MAX_BODY_BYTES = 2048
const MAX_PATH = 200
const MAX_LOCALE = 10
const MAX_PROP = 100

const bodySchema = z.object({
  name: z.enum(EVENT_NAMES),
  anon_id: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  path: z.string().optional(),
  locale: z.string().optional(),
  props: z.record(z.string(), z.unknown()).optional(),
})

export interface AnalyticsEvent {
  name: EventName
  anonId: string
  path: string | null
  locale: string | null
  props: EventProps
}

export function sanitizeProps(input: Record<string, unknown>): EventProps {
  const props: EventProps = {}
  for (const key of PROP_KEYS) {
    const value = input[key]
    if (typeof value === 'string') props[key] = value.slice(0, MAX_PROP)
    else if (typeof value === 'number' && Number.isFinite(value)) props[key] = value
  }
  return props
}

export function parseEvent(text: string): AnalyticsEvent | null {
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return null
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return null
  }
  const parsed = bodySchema.safeParse(json)
  if (!parsed.success) return null
  const { name, anon_id, path, locale, props } = parsed.data
  return {
    name,
    anonId: anon_id,
    // Query strings can carry emails and tokens; only the route is kept.
    path: path ? path.split(/[?#]/)[0].slice(0, MAX_PATH) : null,
    locale: locale ? locale.slice(0, MAX_LOCALE) : null,
    props: sanitizeProps(props ?? {}),
  }
}

// "CUBOT" is a phone brand, so a bare /bot/ would drop real players.
const BOT = /(?<!cu)bot\b|bot\/|crawler|spider|slurp|facebookexternalhit|^whatsapp\/|headless|lighthouse/i

export function isBot(userAgent: string): boolean {
  return !userAgent || BOT.test(userAgent)
}
