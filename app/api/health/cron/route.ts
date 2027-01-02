import { countEvents, MAX_EVENT_ROWS } from '@/lib/analytics/capacity'
import { jobStatuses } from '@/lib/ops/cron-jobs'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('Unauthorized', { status: 401 })
  }
  const rows = await countEvents()
  const warnings: string[] = []
  if (rows === null) warnings.push('analytics_events_uncounted')
  else if (rows >= MAX_EVENT_ROWS) warnings.push('analytics_events_full')

  const { data, error } = await createAdminClient()
    .from('cron_heartbeats')
    .select('job, last_ok_at, last_status, last_error, updated_at')
  if (error || !data) {
    return Response.json({ status: 'degraded', warnings: [...warnings, 'heartbeats_unreadable'] }, { status: 503 })
  }

  // Both kinds of trouble are listed, so a full table cannot hide a stopped job.
  const jobs = jobStatuses(data, new Date())
  warnings.push(...jobs.filter((job) => job.state === 'overdue').map((job) => `cron_overdue:${job.job}`))
  const ok = warnings.length === 0
  return Response.json({ status: ok ? 'ok' : 'degraded', warnings, jobs }, { status: ok ? 200 : 503 })
}
