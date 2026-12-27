import { isBot, MAX_BODY_BYTES, parseEvent } from '@/lib/analytics/events'
import { createLimiter } from '@/lib/analytics/limiter'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'

const limiter = createLimiter({ perKey: 30, global: 600, windowMs: 60_000 })

const reply = (status: number) => new Response(null, { status })

async function sessionUserId(): Promise<string | null> {
  try {
    const { data } = await createClient().auth.getUser()
    return data.user?.id ?? null
  } catch {
    return null
  }
}

// Anonymous beacon from the browser. Nothing from the request (IP, user agent)
// is stored beyond the allow-listed event fields.
export async function POST(request: Request) {
  if (isBot(request.headers.get('user-agent') ?? '')) return reply(204)
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return reply(400)

  const event = parseEvent(await request.text())
  if (!event) return reply(400)
  if (!limiter.allow(event.anonId)) return reply(429)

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
  } catch {
    console.warn('[events] insert failed')
  }
  return reply(204)
}
