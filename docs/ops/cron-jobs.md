# Scheduled jobs

Schedules are cron expressions in UTC, taken from production's `cron.job` on 2026-12-27.
To refresh, run this in the production SQL editor and **redact any token or `CRON_SECRET`** before pasting it anywhere:

```sql
select jobname, schedule, command from cron.job order by jobname;
```

11 jobs run in production today; `prune-analytics-events` makes 12 once the Spec 0 migration is applied there, and `payout-watch` makes 13 once scheduled.

## Jobs with a route in this repo (7)

Each sends an HTTP request with the `CRON_SECRET` bearer. If the app is down, they fail. Their schedules exist only in production's `cron.job`.

| Job | Schedule | Route in repo |
|---|---|---|
| `cascade-season-invitations` | `5 * * * *` | `app/api/cron/cascade-season-invitations/route.ts` |
| `execute-account-deletions` | `30 2 * * *` | `app/api/cron/execute-account-deletions/route.ts` |
| `confirm-to-play` | `15 * * * *` | `app/api/cron/confirm-to-play/route.ts` (**new, schedule it at deploy**; asks, reminds and releases entrants of cups with confirmation on) |
| `fixture-reminders` | `*/10 * * * *` | `app/api/cron/fixture-reminders/route.ts` |
| `payout-watch` | `*/30 * * * *` | `app/api/cron/payout-watch/route.ts` (**new, Spec 1c: not scheduled in production yet**, see [release-2027-01-specs-1abc.md](release-2027-01-specs-1abc.md)) |
| `refund-abandoned-coin-discounts` | `0 * * * *` | `app/api/cron/refund-abandoned-coin-discounts/route.ts` |
| `resolve-noshow-matches` | `0 * * * *` | `app/api/cron/resolve-noshow-matches/route.ts` |
| `snapshot-ranks` | `5 23 * * *` | `app/api/cron/snapshot-ranks/route.ts` |

## Jobs that exist only in the database (no app route)

| Job | Schedule | Scheduled by | Does |
|---|---|---|---|
| `expire-unconfirmed-signups` | `17 * * * *` | `074_expire_unconfirmed_signups.sql` | Deletes accounts left unconfirmed |
| `prune-account-rate-limit-events` | `10 3 * * *` | `20261007120000_account_rate_limit_events.sql` | Deletes rate-limit rows older than 2 days |
| `prune-chat-messages` | `15 3 * * *` | `20261005150000_chat_5c.sql` | Deletes chat messages older than 30 days |
| `prune-chat-rate-limit-events` | `0 3 * * *` | `20261005150000_chat_5c.sql` | Chat cleanup: rate-limit rows older than 2 days |
| `prune-chat-usage-daily` | `30 3 * * *` | `20261005150000_chat_5c.sql` | Chat cleanup: daily usage rows older than 40 days |
| `prune-analytics-events` | `20 3 * * *` | `20270102090000_analytics_events_age_only_prune.sql` | **New, not in production yet.** Deletes analytics events older than 13 months, and nothing else |

## Monitoring

- `GET /api/health` is public and answers `{"status":"ok"}` (200) or `{"status":"degraded"}` (503). It only checks the database.
- `GET /api/health/cron` needs `Authorization: Bearer <CRON_SECRET>`. It lists every job and answers 503 if a job with a route has had no successful run for more than two intervals. Database-only jobs show `not_monitored`; check those in `cron.job_run_details`.
- The events table holds about 500,000 rows at most. When it is full, `POST /api/events` records nothing new (existing rows are kept) until the 13-month rule removes some.
- `/api/health/cron` lists every problem in `warnings`, so one cannot hide another: `analytics_events_full`, `analytics_events_uncounted` (the table could not be counted), `cron_overdue:<job>` and `heartbeats_unreadable`. Any warning makes it answer 503, so **read the body**, not only the status code.
- A heartbeat says the route finished, not that every item inside it succeeded: a job that swallows an error still reports `ok`.
- Before deploying, apply `20261228120000_register_cron_heartbeats.sql` (see [production-handoff.md](production-handoff.md)) in production, or the jobs show `overdue` until they first run.
