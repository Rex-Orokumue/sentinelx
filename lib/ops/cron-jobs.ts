// Every scheduled job. Schedules are from production's cron.job (UTC); keep them
// in step with docs/ops/cron-jobs.md. Only jobs with a route report a heartbeat,
// the rest run entirely inside the database.

export interface CronJob {
  job: string
  schedule: string
  expectedEveryMinutes: number
  route: boolean
}

const route = (job: string, schedule: string, expectedEveryMinutes: number): CronJob =>
  ({ job, schedule, expectedEveryMinutes, route: true })
const databaseOnly = (job: string, schedule: string, expectedEveryMinutes: number): CronJob =>
  ({ job, schedule, expectedEveryMinutes, route: false })

export const CRON_JOBS: readonly CronJob[] = [
  route('cascade-season-invitations', '5 * * * *', 60),
  route('confirm-to-play', '15 * * * *', 60),
  route('execute-account-deletions', '30 2 * * *', 1440),
  route('fixture-reminders', '*/10 * * * *', 10),
  route('payout-watch', '*/30 * * * *', 30),
  route('refund-abandoned-coin-discounts', '0 * * * *', 60),
  route('resolve-noshow-matches', '0 * * * *', 60),
  route('snapshot-ranks', '5 23 * * *', 1440),
  databaseOnly('expire-unconfirmed-signups', '17 * * * *', 60),
  databaseOnly('prune-account-rate-limit-events', '10 3 * * *', 1440),
  databaseOnly('prune-analytics-events', '20 3 * * *', 1440),
  databaseOnly('prune-chat-messages', '15 3 * * *', 1440),
  databaseOnly('prune-chat-rate-limit-events', '0 3 * * *', 1440),
  databaseOnly('prune-chat-usage-daily', '30 3 * * *', 1440),
]

export interface HeartbeatRow {
  job: string
  last_ok_at: string | null
  last_status: string | null
  last_error: string | null
  updated_at: string
}

export type JobState = 'ok' | 'waiting' | 'overdue' | 'not_monitored'

/** Overdue means no success for more than two intervals. */
export function jobStatuses(rows: HeartbeatRow[], now: Date) {
  const byJob = new Map(rows.map((row) => [row.job, row]))
  return CRON_JOBS.map(({ job, schedule, expectedEveryMinutes, route: monitored }) => {
    const row = byJob.get(job)
    const within = (iso: string) => now.getTime() - Date.parse(iso) <= 2 * expectedEveryMinutes * 60_000
    let state: JobState = 'overdue'
    if (!monitored) state = 'not_monitored'
    else if (row?.last_ok_at) state = within(row.last_ok_at) ? 'ok' : 'overdue'
    // Registered but not run yet: updated_at is still the day it was registered.
    else if (row?.last_status === 'pending') state = within(row.updated_at) ? 'waiting' : 'overdue'
    return {
      job,
      schedule,
      state,
      lastOkAt: row?.last_ok_at ?? null,
      lastStatus: row?.last_status ?? null,
      lastError: row?.last_error ?? null,
    }
  })
}
