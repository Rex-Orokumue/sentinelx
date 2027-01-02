import { createAdminClient } from '@/lib/supabase/admin'

export type CronOutcome = { ok: true } | { ok: false; error: string }

/** Error text that is safe to store or log: no secrets, emails or phone numbers, short. */
function clean(message: unknown): string {
  let text = String(message)
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    .replace(/(\+|\b)\d{10,15}\b/g, '[number]')
  const secret = process.env.CRON_SECRET
  if (secret) text = text.split(secret).join('[redacted]')
  return text.slice(0, 300)
}

/** Never throws: a job must not fail because its bookkeeping did. */
export async function recordHeartbeat(job: string, outcome: CronOutcome): Promise<void> {
  try {
    const now = new Date().toISOString()
    const { error } = await createAdminClient()
      .from('cron_heartbeats')
      .upsert(
        {
          job,
          updated_at: now,
          last_status: outcome.ok ? 'ok' : 'error',
          last_error: outcome.ok ? null : clean(outcome.error),
          // Left out on failure, so the last success stays on record.
          ...(outcome.ok ? { last_ok_at: now } : {}),
        },
        { onConflict: 'job' },
      )
    if (error) console.warn(`[cron] heartbeat for ${job} not recorded: ${clean(error.message)}`)
  } catch (error) {
    console.warn(`[cron] heartbeat for ${job} not recorded: ${clean(error instanceof Error ? error.message : error)}`)
  }
}
