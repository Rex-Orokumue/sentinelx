# Measure and tidy — design

**Date:** 2026-12-27
**Status:** draft for review (nothing built)
**Part of:** the rebuild plan, Phase 0. Specs 1a/1b/1c (fixtures), 2 (the face), 3 (hosts), 4 (sponsors/scale) follow and are judged on the numbers this spec makes readable.

---

## 1. The problem

Sentinel X has 204 registered players, ~11 real tournaments and a three-to-four-person team. Every strategic question we now care about is a *rate*: how many sign-ups enter a cup, how many return, how full cups fill, how fast prizes are paid, whether the weekly rhythm holds. None of those can be read from the product today. The numbers in the rebuild plan were produced by hand-run SQL pasted from a chat.

Specific gaps, each verified in the repo:

1. **No product analytics.** `app/[locale]/layout.tsx` mounts `@vercel/analytics` and `@vercel/speed-insights`, but production is a cPanel/Passenger Node build, not Vercel; those scripts report to endpoints that only exist on Vercel, so they most likely collect nothing (to be confirmed, §4.H).
2. **The top of the sign-up funnel is invisible.** `supabase/migrations/074_expire_unconfirmed_signups.sql` hourly deletes any `auth.users` row unconfirmed for 24h with no activity — its own comment says "20% of signups here never confirm". So the 204 excludes everyone who never confirmed their email, and no table records that they ever tried.
3. **Test data pollutes the real numbers.** A "DRY RUN — Clash Squad 2v2" tournament (8 entrants) sits beside real ones, and `tournaments` has no test flag. (An earlier draft treated the 2027-12-20 start date of "SentinelX DLS Community Cup 4" as a typo; the team confirmed it is intentional, so it is left alone.)
4. **Cron is invisible and fragile.** Only some scheduled jobs live in migrations (chat pruning, `expire-unconfirmed-signups`, `account_rate_limit_events` pruning). The six jobs that call Next routes (`app/api/cron/*`: `cascade-season-invitations`, `execute-account-deletions`, `fixture-reminders`, `refund-abandoned-coin-discounts`, `resolve-noshow-matches`, `snapshot-ranks`) are scheduled outside the repo (`supabase/migrations/20260907120000_player_statuses.sql` says so explicitly). They run through one Node process on cPanel. If that process is down, they fail silently.
5. **There is no health endpoint** (`app/api/` has no `health`).
6. **`Africa/Lagos` is a string literal in five code files** (`lib/format.ts`, `lib/matches/noshow.ts`, `lib/dashboard/countdown.ts`, `lib/community/best-play-query.ts`, `lib/community/challenges.ts`) plus a comment in `lib/tournaments/round-schedule.ts`.

## 2. Goals

- One admin page that answers, from live data and in one screen: weekly active players, the sign-up → entry funnel, cup fill rate, returning share per cup, repeat-play distribution, payout speed against the 24-hour promise, and days since the last cup.
- Capture only the events that no existing table already records. Everything else is derived from tables the platform already writes.
- Real metrics exclude test tournaments.
- Every scheduled job is documented in the repo, and the Node-hosted ones report a heartbeat; an external monitor can alert when the site or a job is down.
- Zero behavior change for players. No new screens for players. No money, auth or permission changes.

## 3. Non-goals

- No third-party analytics SaaS and no personal data in analytics.
- No per-cup or per-player timezone (that is Spec 1b / the multi-country layer). This spec only centralizes the existing constant.
- No new cup templates, announcement kit or admin queue (Spec 1c); no host features (Spec 3).
- No production data changes or migrations applied by the agent (AGENTS.md rule 4). The user applies migrations to production after staging passes.
- No fix for the *causes* of low activation or retention — this spec only makes them measurable.

## 4. Design

### A. `analytics_events` — only what no table already records

```sql
CREATE TABLE public.analytics_events (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text        NOT NULL CHECK (name IN (
               'cup_page_view','join_click','signup_start','signup_step',
               'share_click','card_link_visit')),
  anon_id    text        NOT NULL,                 -- random id from a first-party cookie, no PII
  user_id    uuid        REFERENCES auth.users(id) ON DELETE SET NULL,  -- set server-side from the session only
  path       text,
  locale     text,
  props      jsonb       NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.analytics_events (name, created_at DESC);
CREATE INDEX ON public.analytics_events (anon_id, created_at DESC);
ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY analytics_events_select ON public.analytics_events FOR SELECT USING (public.is_staff());
```

- **Writes** go only through a service-role route handler. No INSERT/UPDATE/DELETE grant for `anon`/`authenticated` (CLAUDE.md rule 9 pattern); `lib/security/write-paths.test.ts` is extended to cover this table.
- **Endpoint:** `POST /api/events` (a plain route handler; `/api/mobile/v1` rules do not apply). The browser calls it with `navigator.sendBeacon` so it survives page navigation. Body ≤ 2 KB, validated with zod; event `name` against the allow-list; `props` keys restricted to an allow-list (`cup_slug`, `game_slug`, `src`, `ref`, `medium`, `referrer_host`, `device_class`, `step`) and every other key is silently dropped server-side. Known bots (by User-Agent) are ignored. Rate-limited per `anon_id` by a small in-process limiter (the production app is a single Node process, so a memory-only counter is enough). The existing DB-backed `lib/rate-limit/account-limiter.ts` is deliberately not used: it inserts and counts a row per hit, which would double the database work of every anonymous beacon. `user_id` is taken from the verified session on the server, never from the body.
- **Privacy:** no IP address, full user-agent, email, phone, WhatsApp number or real name is stored. `ref` is the public referral code (a username). `anon_id` lives in a first-party cookie (`sx_aid`, 180 days). Raw events are deleted after 13 months by a cron job in the migration (same pattern as `prune-chat-messages`).
- **Events, and where each funnel step actually comes from:**

| Funnel step | Source |
|---|---|
| Visited a cup page | `analytics_events.cup_page_view` |
| Clicked Join | `analytics_events.join_click` |
| Started sign-up (includes people later purged) | `analytics_events.signup_start`, `signup_step` |
| Confirmed email | `auth.users.email_confirmed_at` |
| Completed profile | `profiles.profile_completed_at` |
| Entered a cup | `tournament_registrations` (`payment_status = 'paid'`, `registered_at`) |
| Checked in | `match_check_ins.checked_in_at` |
| Submitted a result | `match_results.created_at` |
| Result confirmed | `match_results.verified_at` |
| Payout requested / paid | `withdrawal_requests.requested_at` / `resolved_at` (confirmed live: `wallet_request_withdrawal` writes `withdrawal_requests` atomically) |
| Arrived via a share card | `analytics_events.card_link_visit` |

### B. Metric views (read by the dashboard via the service role)

Views are created without grants to `anon`/`authenticated`; the admin page reads them through `createAdminClient()` after `requireAdmin()`.

1. **`v_real_tournaments`** — `tournaments` where `is_test = false` (§D).
2. **`v_weekly_active_players`** — per week: *entered-active* (paid registration, check-in or result submission) and *playing-active* (check-in or result submission only).
3. **`v_signup_funnel_weekly`** — per week: distinct `signup_start` anon ids, confirmed accounts created that week, profile-completed, first paid entry within 7 days of `created_at`.
4. **`v_cup_fill`** — per real tournament: `max_players`, paid entrants, fill %, entrants who had a paid entry in an earlier real tournament (returning share) — the logic of the ad-hoc query 3 used in planning.
5. **`v_repeat_play`** — number of real tournaments entered → players (the logic of queries 1–2), plus "signed up, never entered".
6. **`v_payout_sla`** — per week: payout requests, median and p90 hours from request to resolution, count and % resolved within 24h.
7. **`v_cup_cadence`** — real tournaments by `tournament_start`, days since the previous one, days since the last one now.

Unconfirmed sign-ups purged by migration 074 appear only through `signup_start` events, never through profiles; the funnel view labels that step "from events (since collection began)".

### C. Admin growth dashboard — `/admin/growth`

- A new admin-only nav entry in `lib/admin/nav.ts` (`adminOnly: true`), gated server-side with `requireAdmin()`.
- A Server Component with no client JS. Mobile-first (375 px): cards for **This week** (weekly active, new sign-ups, entered-within-7-days %), **Funnel**, **Cups** (fill rate and returning share for the last 8), **Retention** (repeat distribution, never-entered count), **Trust** (payout median/p90, % within 24h, disputes this week from `matches.disputed_at`), **Cadence** (days since last cup, with a warning at > 7).
- A "targets" row showing the plan's baselines (§1 of the rebuild plan) beside the current value: sign-ups ~6/week → 20; entered within 7 days 58% → 70%; repeat 36% → 45%; avg 18.5 entries/cup → 24.
- A footer states which metrics are derived from existing tables (history available) and which come from events (collecting since the date of the first row).

### D. Data hygiene

- **`tournaments.is_test boolean NOT NULL DEFAULT false`** (additive). Metric views exclude `is_test`. The admin tournament form gets an admin-only checkbox. The "DRY RUN — Clash Squad 2v2" tournament is flagged by an admin through the UI (not by SQL, not deleted: before touching it the plan step inspects what its 8 entrants, matches and `sx_score_events` affected).
- Public pages are **not** retro-filtered by `is_test` (62 files query `tournaments`). Test tournaments must stay `draft` or `cancelled`; the plan step audits every public listing (tournaments page, home summary, sitemap, rankings, hall of fame, season pages) to confirm they already exclude those statuses and adds a test for each.
- **"SentinelX DLS Community Cup 4"** keeps its 2027-12-20 start date (confirmed intentional). It is a real, future cup: metric views include it as `upcoming`, never as played, so it must not distort fill or cadence numbers.

### E. Cron documentation, heartbeats and uptime

- **`docs/ops/cron-jobs.md`:** every scheduled job — name, schedule, what it calls, expected cadence, owner. The six route-based jobs are not in the repo, so the user runs a read-only `select jobname, schedule, command from cron.job` in the production SQL editor and the result is committed **with any bearer token or `CRON_SECRET` in `command` redacted**. The agent does not touch production.
- **`cron_heartbeats`** (`job text PRIMARY KEY, last_ok_at timestamptz, last_status text, last_error text`, service-role writes only). Each of the six `app/api/cron/*` routes records success or failure at the end of its run, after the existing `CRON_SECRET` bearer check. A failure inside the handler records the error but the route still responds as it does today.
- **`GET /api/health`** (public): `{ ok, db, time }`, with a database ping capped at 3 s; no version, no config, no job detail.
- **`GET /api/health/cron`** (requires the existing `CRON_SECRET` bearer): lists each job's last heartbeat against its expected cadence from a constant in `lib/ops/cron-jobs.ts`, returning 503 if any is overdue by more than 2 intervals.
- An external HTTP uptime monitor (the user chooses any free one) is pointed at both endpoints and alerts by email or WhatsApp. This is documented in `docs/ops/`, not coded.
- **Backups:** a checklist item in `docs/ops/` for the user to record the Supabase plan and backup/PITR status. Not verifiable from the repo.

### F. One timezone constant

`lib/time/zone.ts` exports `PLATFORM_TIMEZONE = 'Africa/Lagos'`; the five code files import it. Behavior is identical (Lagos has no DST). A test fails if a literal `'Africa/Lagos'` appears in `lib/` outside that file. Per-cup and per-player timezones remain deferred.

### G. Legacy accounts — correction to the plan

The rebuild plan assumed the ~143 accounts without `profile_completed_at` were "never prompted". They were: `resolveOnboardingGate()` redirects any signed-in user with a null `profile_completed_at` to `/onboarding/profile` on their next `/dashboard` visit (`lib/supabase/middleware.ts`). They simply haven't come back since the step shipped (~28 Sep). So the work is re-engagement, not a new prompt. This spec only adds a dashboard count — accounts with no completed profile and `auth.users.last_sign_in_at` older than 30 days (the `last_active` column in the schema belongs to push-notification device tokens, not to players, so it is not a usable last-seen signal) — to size that opportunity. Outreach is a later decision.

### H. Vercel analytics scripts

Confirm in the production network tab whether `/_vercel/insights/*` requests succeed. If they do not, remove `<Analytics />` and `<SpeedInsights />` from `app/[locale]/layout.tsx` and the two dependencies, which also helps the homepage's ~300 KB first-load budget. This is an isolated, reversible change decided at the plan step.

## 5. Security and compatibility

- Both new tables follow rule 9: enabled RLS, service-role writes, no write grants for `anon`/`authenticated`. Views have no grants to those roles.
- `/api/events` accepts anonymous traffic, so it is rate-limited, size-capped, allow-listed and never trusts a client-supplied `user_id`.
- The metrics page is staff-only on the server; `middleware.ts` is not the gate.
- No existing table is altered except the additive `tournaments.is_test`. No existing behavior changes for players.
- Privacy policy and consent wording for first-party analytics are a lawyer item (see the plan's legal checklist); the cookie is first-party, holds a random id and no PII.

## 6. Testing

- **Unit (vitest):** event allow-list and prop-stripping; oversized and malformed bodies rejected; bot UA ignored; `user_id` from body ignored; rate limit; `/api/health` shape and 3 s cap; `/api/health/cron` overdue logic; timezone-literal guard; `requireAdmin` on `/admin/growth`; write-paths extended for the new tables.
- **SQL tests** under `supabase/tests/` (pattern: `chat_5c.sql`, run in a rolled-back transaction on staging): seed a few players, cups, check-ins, results and withdrawals and assert weekly active, funnel, fill/returning, repeat distribution and payout SLA numbers, including `is_test` exclusion.
- **Replay check:** run the views on staging and compare against the planning numbers (204 sign-ups, 118 entered, 43 repeat, 15 with 4+, 86 never entered). Differences must be explained by the `is_test` exclusion and nothing else.
- `npx vitest run`, `npm run lint`, `npm run build` before any push (AGENTS.md); no piping into `grep` before `git push`.

## 7. Rollout

1. Worktree off `origin/main`; migration named with a UTC timestamp (e.g. `20261228090000_analytics_events_and_views.sql`).
2. Apply to staging (`sentinelx-staging`) and run the SQL tests and the replay check.
3. The user applies the migration to production, then deploys.
4. Admin flags the dry-run tournament through the admin UI.
5. The user runs the `cron.job` query, commits the redacted result into `docs/ops/cron-jobs.md`, and sets up the uptime monitor.
6. Update `ROADMAP.md`.

Everything except step 3's production migration and the step 4 data edit is code and docs reviewed in a normal PR; no change affects a live cup.

## 8. Decisions on the open questions

1. **Live payout table:** `withdrawal_requests`, written by `wallet_request_withdrawal`. The payout SLA view reads it.
2. **Weekly active:** both definitions are shown. *Entered-active* = paid registration, check-in or result submission in 7 days. *Playing-active* = check-in or result submission only. The plan's ~60 weekly-active target uses playing-active; the gap between the two measures the no-show problem.
3. **Uptime monitor:** a free external monitor pinging `/api/health` and `/api/health/cron`, alerting by phone push. The team picks the product; no code is involved.
4. **Analytics cookie consent:** ship now with one line added to the privacy page describing the first-party random-ID cookie; the lawyer is told and may change the wording later. The cookie holds no personal data.
5. **Admin minutes per cup:** out of scope. The team tracks it informally for two cups; a field is added later only if the habit sticks.
6. **Cup 4 start date:** 2027-12-20 is intentional and stays.
