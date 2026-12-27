import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CRON_JOBS, jobStatuses, type HeartbeatRow } from './cron-jobs'

const now = new Date('2026-12-28T12:00:00Z')
const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString()
const row = (job: string, over: Partial<HeartbeatRow> = {}): HeartbeatRow =>
  ({ job, last_ok_at: ago(1), last_status: 'ok', last_error: null, updated_at: ago(1), ...over })
const healthy = () => CRON_JOBS.filter((j) => j.route).map((j) => row(j.job))
const stateOf = (job: string, rows: HeartbeatRow[]) => jobStatuses(rows, now).find((s) => s.job === job)!.state
const withRow = (replacement: HeartbeatRow) => healthy().map((r) => (r.job === replacement.job ? replacement : r))

describe('CRON_JOBS', () => {
  it('has a route entry for exactly the cron routes in the repo', () => {
    const folders = readdirSync('app/api/cron', { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    expect(CRON_JOBS.filter((j) => j.route).map((j) => j.job).sort()).toEqual(folders.sort())
    for (const job of CRON_JOBS) if (job.route) expect(existsSync(`app/api/cron/${job.job}/route.ts`)).toBe(true)
  })

  it('agrees with the schedules written in the ops doc', () => {
    const doc = readFileSync('docs/ops/cron-jobs.md', 'utf8')
    const documented = Array.from(doc.matchAll(/^\| `([a-z-]+)` \| `([^`]+)` \|/gm)).map((m) => `${m[1]} ${m[2]}`)
    expect(CRON_JOBS.map((j) => `${j.job} ${j.schedule}`).sort()).toEqual(documented.sort())
  })

  it('expects each job as often as its schedule says', () => {
    for (const { schedule, expectedEveryMinutes } of CRON_JOBS) {
      const [minute, hour] = schedule.split(' ')
      const expected = minute.startsWith('*/') ? Number(minute.slice(2)) : hour === '*' ? 60 : 1440
      expect(expectedEveryMinutes).toBe(expected)
    }
  })
})

describe('jobStatuses', () => {
  it('reports database-only jobs as not monitored', () => {
    expect(stateOf('prune-chat-messages', healthy())).toBe('not_monitored')
    expect(jobStatuses(healthy(), now).filter((s) => s.state === 'overdue')).toEqual([])
  })

  it('flags a job only once its last success is older than two intervals', () => {
    expect(stateOf('fixture-reminders', withRow(row('fixture-reminders', { last_ok_at: ago(20) })))).toBe('ok')
    expect(stateOf('fixture-reminders', withRow(row('fixture-reminders', { last_ok_at: ago(21) })))).toBe('overdue')
  })

  it('gives a job that has not run yet two intervals from when it was registered', () => {
    const pending = { last_ok_at: null, last_status: 'pending' }
    expect(stateOf('snapshot-ranks', withRow(row('snapshot-ranks', { ...pending, updated_at: ago(2880) })))).toBe('waiting')
    expect(stateOf('snapshot-ranks', withRow(row('snapshot-ranks', { ...pending, updated_at: ago(2881) })))).toBe('overdue')
  })

  it('flags a job that has only ever failed, and one with no row at all', () => {
    expect(stateOf('snapshot-ranks', withRow(row('snapshot-ranks', { last_ok_at: null, last_status: 'error' })))).toBe('overdue')
    expect(stateOf('snapshot-ranks', healthy().filter((r) => r.job !== 'snapshot-ranks'))).toBe('overdue')
  })
})
