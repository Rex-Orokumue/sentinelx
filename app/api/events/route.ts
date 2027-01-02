import { eventsFull, noteInserted } from '@/lib/analytics/capacity'
import { isBot, MAX_BODY_BYTES, parseEvent } from '@/lib/analytics/events'
import { createDailyCounter, createLimiter, type Rule } from '@/lib/analytics/limiter'
import { isSameSite } from '@/lib/analytics/same-site'
import { sourceKey } from '@/lib/analytics/source'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'

const limiter = createLimiter({ global: 600, windowMs: 60_000 })
const PER_VISITOR = 30
// Generous because Nigerian mobile carriers put many phones behind one address.
const PER_SOURCE = 120
const daily = createDailyCounter(20_000)

const reply = (status: number) => new Response(null, { status })

// Content-Length can be missing or wrong, so stop reading at the limit too.
async function readBody(request: Request): Promise<string | null> {
  const reader = request.body?.getReader()
  if (!reader) return ''
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return Buffer.concat(chunks).toString('utf8')
    size += value.byteLength
    if (size > MAX_BODY_BYTES) {
      void reader.cancel().catch(() => {})
      return null
    }
    chunks.push(value)
  }
}

async function sessionUserId(): Promise<string | null> {
  try {
    const { data } = await createClient().auth.getUser()
    return data.user?.id ?? null
  } catch {
    return null
  }
}

// Anonymous beacon from the browser. The IP address is only ever counted by its
// salted hash in memory; neither it nor the user agent is stored or logged.
export async function POST(request: Request) {
  if (isBot(request.headers.get('user-agent') ?? '')) return reply(204)
  if (!isSameSite(request.headers)) return reply(403)
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return reply(400)

  const body = await readBody(request)
  const event = body === null ? null : parseEvent(body)
  if (!event) return reply(400)
  const rules: Rule[] = [[`anon:${event.anonId}`, PER_VISITOR]]
  const source = sourceKey(request.headers)
  if (source) rules.push([source, PER_SOURCE])
  if (source && daily.full(source)) return reply(429)
  if (!limiter.allow(rules)) return reply(429)
  if (source) daily.hit(source)
  if (await eventsFull()) return reply(204)

  try {
    const { error } = await createAdminClient().from('analytics_events').insert({
      name: event.name,
      anon_id: event.anonId,
      user_id: await sessionUserId(),
      path: event.path,
      locale: event.locale,
      props: event.props,
    })
    if (error) console.warn('[events] insert failed')
    else noteInserted()
  } catch {
    console.warn('[events] insert failed')
  }
  return reply(204)
}
