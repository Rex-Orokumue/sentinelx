import { countEvents, MAX_EVENT_ROWS } from '@/lib/analytics/capacity'
import { jobStatuses } from '@/lib/ops/cron-jobs'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('Unauthorized', { status: 401 })
  }
  const { data, error } = await createAdminClient()
    .from('cron_heartbeats')
    .select('job, last_ok_at, last_status, last_error, updated_at')
  if (error || !data) return Response.json({ status: 'degraded' }, { status: 503 })

  const jobs = jobStatuses(data, new Date())
  const rows = await countEvents()
  const warnings = rows !== null && rows >= MAX_EVENT_ROWS ? ['analytics_events_full'] : []
  const ok = warnings.length === 0 && jobs.every((job) => job.state !== 'overdue')
  return Response.json({ status: ok ? 'ok' : 'degraded', warnings, jobs }, { status: ok ? 200 : 503 })
}
