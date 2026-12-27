import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

const DB_TIMEOUT_MS = 3000

// Public, for an uptime monitor. One word, never why.
export async function GET() {
  let ok = false
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const ping = createAdminClient().from('cron_heartbeats').select('job').limit(1)
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), DB_TIMEOUT_MS)
    })
    const { error } = await Promise.race([ping, timeout])
    ok = !error
  } catch {
    ok = false
  } finally {
    clearTimeout(timer)
  }
  return Response.json(
    { status: ok ? 'ok' : 'degraded' },
    { status: ok ? 200 : 503, headers: { 'cache-control': 'no-store' } },
  )
}
