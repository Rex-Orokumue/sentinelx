# Measure and Tidy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Spec:** `docs/superpowers/specs/2026-12-27-measure-and-tidy-design.md` (read it first; this plan only says how).

**Goal:** Make Sentinel X's growth and trust numbers readable on one admin page, keep test data out of them, and make scheduled jobs and uptime visible, with no change to what players see.

**Architecture:** One additive migration adds `analytics_events`, `cron_heartbeats`, `tournaments.is_test` and read-only metric views. A service-role `/api/events` route (in-process rate limit, allow-listed names and props) receives beacons from a few client emitters. The six cron routes record heartbeats; two health routes expose them. A server-rendered `/admin/growth` page reads the views through `createAdminClient()` after `requireAdmin()`. A single `PLATFORM_TIMEZONE` constant replaces five string literals.

**Tech Stack:** PostgreSQL/Supabase migration + SQL assertions, Next.js 14 route handlers and Server Components, Zod, Vitest.

**Hard rules for this plan (AGENTS.md / CLAUDE.md):** work in the branch the session gives you (`claude/focused-einstein-se1slq`), check `git worktree list` first and stop to ask if AGENTS.md's worktree rule conflicts with that; never apply migrations to production (staging only: `sentinelx-staging`, project `ofxmoxpvwbemfouaowoa`); new migration filename uses a UTC timestamp; do not commit secrets; run `npx vitest run` **without piping it**, then `npm run lint` and `npm run build`, before any push; no PR unless the user asks. **Stop and ask** if any file, function or column named below does not exist or has a different shape, or if a step would touch production data, RLS/grants, auth or money flows in a way this plan doesn't say.

---

### Task 0: Preconditions

- [ ] Run `git branch --show-current`, `git status --short`, `git worktree list`; read `AGENTS.md` "Specs and plans" and its stop-and-ask list. Confirm the spec and this plan are committed.
- [ ] Confirm every name this plan relies on: `lib/admin/auth.ts` (`requireAdmin`), `lib/admin/nav.ts` (`ADMIN_NAV`), `lib/supabase/admin.ts` (`createAdminClient`), `lib/security/write-paths.test.ts`, `components/tournament/RegistrationPanel.tsx`, `components/auth/SignupWizard.tsx`, `components/community/ShareButton.tsx`, `components/admin/TournamentForm.tsx`, `lib/tournaments/admin-schema.ts`, `lib/tournaments/admin-actions.ts`, `app/api/cron/*` (six routes), `app/sitemap.ts`, the privacy page and `messages/{en,fr,pcm}.json`. Stop and ask if any is missing.

### Task 1: One timezone constant (no database)

**Files:**
- Create: `lib/time/zone.ts`, `lib/time/zone.test.ts`
- Modify: `lib/format.ts`, `lib/matches/noshow.ts`, `lib/dashboard/countdown.ts`, `lib/community/best-play-query.ts`, `lib/community/challenges.ts` (the comment in `lib/tournaments/round-schedule.ts` stays)

- [ ] Write `lib/time/zone.test.ts` first: (a) `PLATFORM_TIMEZONE === 'Africa/Lagos'`; (b) a guard that reads every `.ts/.tsx` under `lib/`, `app/`, `components/` (skip `*.test.ts*`, `types.ts`) and fails if the literal `'Africa/Lagos'` appears anywhere except `lib/time/zone.ts` and comments. Run it and watch (b) fail on the five sites.
- [ ] Create `lib/time/zone.ts` exporting `PLATFORM_TIMEZONE = 'Africa/Lagos' as const`.
- [ ] Replace the literal in the five files with an import (`const TZ = PLATFORM_TIMEZONE` where a local `TZ` exists). No other edits.
- [ ] Run `npx vitest run lib/time lib/format.test.ts lib/matches lib/dashboard lib/community` and check nothing else changed behavior. Commit after `git diff --stat` shows only these files.

### Task 2: Migration and SQL assertions

**Files:**
- Create: `supabase/migrations/20261228090000_measure_and_tidy.sql`
- Create: `supabase/tests/measure_and_tidy.sql`
- Modify: `lib/security/write-paths.test.ts`, `lib/supabase/types.ts` (generated, Task 11)

- [ ] Write `supabase/tests/measure_and_tidy.sql` first, in the pattern of `supabase/tests/chat_5c.sql`: a single `DO $$ … $$` on staging only that seeds throwaway auth users (`zzqa_` prefix), two real-like tournaments, one `is_test` tournament, registrations, check-ins, results and a withdrawal with known timestamps, then asserts: weekly active (both definitions), funnel counts, fill rate and returning share, repeat distribution including "never entered", payout median/p90/% within 24h, cadence, **and that the `is_test` tournament is excluded from every view**; also asserts `anon` and `authenticated` cannot SELECT the views or write the new tables. It ends with `raise exception 'ALL_PASSED_ROLLBACK'`; header comment says "STAGING ONLY, expected output: ALL_PASSED_ROLLBACK".
- [ ] Write the migration (idempotent where cheap, commented like the spec):
  - `ALTER TABLE public.tournaments ADD COLUMN is_test boolean NOT NULL DEFAULT false;`
  - `analytics_events` exactly as spec §4A (CHECK on `name`, two indexes, RLS on, staff SELECT policy via `public.is_staff()`, **no** write grants or policies for `anon`/`authenticated`; `REVOKE ALL ... FROM anon, authenticated` then `GRANT SELECT` only if the staff policy needs it, matching how `client_error_logs` behaves).
  - `cron_heartbeats (job text PRIMARY KEY, last_ok_at timestamptz, last_status text, last_error text, updated_at timestamptz NOT NULL DEFAULT now())`, RLS on, service-role writes only.
  - Views `v_real_tournaments`, `v_weekly_active_players`, `v_signup_funnel_weekly`, `v_cup_fill`, `v_repeat_play`, `v_payout_sla`, `v_cup_cadence`, plus a small `v_profile_completion_gap` (accounts with `profile_completed_at IS NULL`, split by `auth.users.last_sign_in_at` older/newer than 30 days). Definitions follow spec §4A table and §4B/§4G: entered-active = paid registration, check-in or result in 7 days; playing-active = check-in or result only; payout SLA reads `withdrawal_requests` (`requested_at`, `resolved_at`, `status`); "upcoming" tournaments (start date in the future) are excluded from fill and cadence; all views filter `is_test = false`. Then `REVOKE ALL ON <each view> FROM anon, authenticated;`.
  - `cron.schedule('prune-analytics-events', '20 3 * * *', $$ DELETE FROM public.analytics_events WHERE created_at < now() - interval '13 months' $$)`, guarded by the `unschedule … exception when others then null` pattern from `074_expire_unconfirmed_signups.sql`.
- [ ] Extend `lib/security/write-paths.test.ts` so `analytics_events` and `cron_heartbeats` are in the server-write-only check (read the file's list handling first; add only what the heuristic needs). Run it and the new SQL test on staging.
- [ ] **Staging apply:** `apply_migration` to `ofxmoxpvwbemfouaowoa` only (confirm the project id before every call), then run `supabase/tests/measure_and_tidy.sql` and expect `ALL_PASSED_ROLLBACK`. Run the Supabase security advisors on staging and fix any new warning (views, RLS). Commit migration + tests after `git diff --stat`.

### Task 3: Events ingestion

**Files:**
- Create: `lib/analytics/events.ts`, `lib/analytics/events.test.ts`, `lib/analytics/limiter.ts`, `lib/analytics/limiter.test.ts`
- Create: `app/api/events/route.ts`, `app/api/events/route.test.ts`

- [ ] Write failing tests first: `parseEvent()` accepts the six allowed names only; strips every `props` key outside the allow-list (`cup_slug, game_slug, src, ref, medium, referrer_host, device_class, step`); caps string lengths; rejects bodies > 2 KB or malformed JSON; ignores a client-sent `user_id`. Limiter test: in-process sliding window (e.g. 30 events/minute per `anon_id` and a global ceiling), old entries pruned so memory is bounded. Route tests (mock `createAdminClient` and the server client): bot User-Agent returns 204 and inserts nothing; valid event inserts one row with `user_id` taken from `supabase.auth.getUser()` (null when signed out); over-limit returns 429 without inserting; insert failure is swallowed (returns 204, logs a generic message, no PII).
- [ ] Implement `lib/analytics/events.ts` (zod schema, allow-lists, `sanitizeProps`), `lib/analytics/limiter.ts` (plain `Map`, no DB), and `app/api/events/route.ts` (`POST` only, `runtime = 'nodejs'`, reads text then parses to enforce the size cap, always responds 204 on accepted or ignored, 400 only for malformed). Use `createAdminClient()` for the insert; never accept `user_id` from the body. Do not store IP or full user-agent.
- [ ] Confirm `middleware.ts`'s matcher already skips `/api` (it does: `|api|` in the exclusion). Run focused tests, commit.

### Task 4: Client emitters

**Files:**
- Create: `lib/analytics/track.ts` (client: `anon_id` cookie `sx_aid`, 180 days, `SameSite=Lax`; `trackEvent(name, props)` using `navigator.sendBeacon` with a JSON `Blob`, `fetch(..., { keepalive: true })` fallback; no-ops on the server and when `navigator.doNotTrack === '1'`)
- Create: `components/analytics/TrackOnMount.tsx` (client; fires one event on mount), `lib/analytics/track.test.ts`
- Modify: `app/[locale]/(public)/tournaments/[slug]/page.tsx` (mount `cup_page_view` with `cup_slug`, `game_slug`), `components/tournament/RegistrationPanel.tsx` (`join_click`), `components/auth/SignupWizard.tsx` (`signup_start` on first mount, `signup_step` with `step` on each advance; no email or username in props), `components/community/ShareButton.tsx` (`share_click`)

- [ ] Write `track.test.ts` first (jsdom, mocked `sendBeacon`): sets the cookie once, reuses it, sends the right body, does nothing under Do Not Track, never throws.
- [ ] Implement `track.ts` and `TrackOnMount.tsx`; add the four call sites with the smallest possible diff (keep Server Components server-side: the page only renders `<TrackOnMount …/>`).
- [ ] `card_link_visit` has no emitter yet (share cards arrive in Phase 2); it stays in the allow-list only. State this in the commit message.
- [ ] Run component/unit tests and a manual check in `npm run dev` (events visible in the Network tab, table row appears on staging only if the dev app points at staging, **never point a local run at production**). Commit.

### Task 5: Heartbeats and health endpoints

**Files:**
- Create: `lib/ops/cron-jobs.ts`, `lib/ops/heartbeat.ts`, `lib/ops/heartbeat.test.ts`, `lib/ops/cron-jobs.test.ts`
- Create: `app/api/health/route.ts`, `app/api/health/route.test.ts`, `app/api/health/cron/route.ts`, `app/api/health/cron/route.test.ts`
- Modify: `app/api/cron/cascade-season-invitations/route.ts`, `execute-account-deletions`, `fixture-reminders`, `refund-abandoned-coin-discounts`, `resolve-noshow-matches`, `snapshot-ranks` (each `route.ts`, plus the existing `route.test.ts` where present)

- [ ] Write failing tests: `recordHeartbeat(job, outcome)` upserts one row (service-role client) and never throws; `overdueJobs(rows, now)` flags a job only when its last success is older than 2× its expected interval and flags a never-reported job only after a grace period; `/api/health` returns `{ ok, db, time }` with the DB ping capped at 3 s and no config or version; `/api/health/cron` returns 401 without the `CRON_SECRET` bearer (same check the cron routes use), 200 when nothing is overdue, 503 when something is.
- [ ] Implement them. `lib/ops/cron-jobs.ts` lists the six route-based jobs with `expectedEveryMinutes`. **The real schedules live outside the repo**: take the values from the user's `cron.job` query (Task 9); until then set them conservatively, mark each `// TODO verify against production cron.job`, and have `/api/health/cron` report them as `unverified` instead of failing. Stop and ask the user for the query result before finalising.
- [ ] In each of the six routes, call `recordHeartbeat` at the end of the handler (success) and in a `catch` (failure, truncated message, no secrets) **after** the existing `CRON_SECRET` check, leaving every existing response and behavior unchanged. Update their existing tests to assert the heartbeat call is made and cannot break the response.
- [ ] Run the focused tests and commit.

### Task 6: `is_test` in the admin tournament flow and public listings

**Files:**
- Modify: `components/admin/TournamentForm.tsx`, `lib/tournaments/admin-schema.ts` (+ its test), `lib/tournaments/admin-actions.ts` (+ tests)
- Modify: `app/sitemap.ts` and any public listing the audit below flags
- Test: add or extend tests beside each

- [ ] Add an admin-only `isTest` checkbox: schema field (default false), mapped to `is_test` in the insert/update at the same place `registration_fee` is mapped (`lib/tournaments/admin-actions.ts`); moderators cannot set it (follow the form's existing admin-only pattern; read it first). Tests: schema default, admin sets, moderator rejected or ignored.
- [ ] **Public audit (spec §4D):** list every public query on `tournaments` (`tournaments` listing page, home summary, `app/sitemap.ts`, rankings, hall of fame, season pages; start from `grep -rn "from('tournaments')" app lib components`, 62 hits). Note `app/sitemap.ts` currently uses `.neq('status', 'draft')`, so a non-draft test cup would be indexed. For each public listing, either confirm it already excludes `is_test` rows through its status filter, or add `.eq('is_test', false)`. **Stop and ask** if a fix would change which real tournaments players or search engines see. Add a test per listing you change.
- [ ] Run focused tests and commit.

### Task 7: Admin growth dashboard

**Files:**
- Create: `lib/admin/growth.ts`, `lib/admin/growth.test.ts`, `app/[locale]/admin/growth/page.tsx`
- Modify: `lib/admin/nav.ts` (add `{ label: 'Growth', href: '/admin/growth', adminOnly: true }`) and any existing nav test

- [ ] Write failing tests for `lib/admin/growth.ts`: it reads each view through an injected admin client, maps rows to a typed `GrowthSnapshot`, computes percentages with zero-division guards, labels the funnel's first step "from events (since collection began)" and carries the "first event" date; targets (sign-ups 20/week, entered within 7 days 70%, repeat 45%, 24 entries per cup, 100% payouts within 24h) live as constants in this file.
- [ ] Implement `lib/admin/growth.ts` and the page: `await requireAdmin()` first (same as `app/[locale]/admin/referrals/page.tsx`), then `createAdminClient()`, no client JS, mobile-first cards at 375 px: This week, Funnel, Cups (last 8), Retention (including the profile-completion gap), Trust, Cadence (warn when no cup has started in 7+ days). Show both weekly-active definitions with the strict one marked as the target metric. Empty-state copy when a view has no rows. English only (admin pages in this repo are English; check one sibling to confirm).
- [ ] Run tests, then `npm run build`; open the page locally against staging data and check it at 375 px width. Commit.

### Task 8: Privacy line (cookie notice)

**Files:** Modify `messages/en.json`, `messages/fr.json`, `messages/pcm.json`; privacy page only if the new key needs a slot

- [ ] Find the existing "Session cookies" list item (`messages/en.json`, privacy section) and add one plain sentence in each locale: Sentinel X sets a first-party cookie holding a random ID, with no personal details, to count visits and improve the platform; it records no IP address. Keep the three files' keys in step (look for an existing parity test and run it). Do not describe legal conclusions. Commit.

### Task 9: Ops docs and the cron inventory

**Files:** Create `docs/ops/cron-jobs.md`, `docs/ops/uptime-and-backups.md`

- [ ] `docs/ops/cron-jobs.md`: the in-repo jobs (`prune-chat-messages` in `070_chat_system.sql`, `expire-unconfirmed-signups` in `074_expire_unconfirmed_signups.sql`, `prune-account-rate-limit-events`, `prune-analytics-events`), the six route jobs with a **blank "production schedule" column**, and instructions: the user runs `select jobname, schedule, command from cron.job order by jobname;` in the production SQL editor and pastes the result **with any token or `CRON_SECRET` redacted**. Do not touch production yourself.
- [ ] `docs/ops/uptime-and-backups.md`: how to point a free monitor with phone-push alerts at `/api/health` (public) and `/api/health/cron` (bearer), and a checklist for the user to record the Supabase plan and whether backups/PITR are on. Mark everything unverifiable from the repo as "to confirm".
- [ ] After the user supplies the query result, fill the schedules, fix the intervals in `lib/ops/cron-jobs.ts`, drop the `unverified` flags, and re-run Task 5 tests. Commit.

### Task 10: Vercel analytics scripts (decision point)

- [ ] **Stop and ask the user** to check production's browser Network tab for `/_vercel/insights/*` requests. If they fail or never appear, remove `<Analytics />`, `<SpeedInsights />` and their imports from `app/[locale]/layout.tsx` and the `@vercel/analytics` and `@vercel/speed-insights` dependencies (`package.json` and lockfile), then run `npm run build` and compare first-load size. If they succeed, leave everything as is and note it in `docs/ops/`. Commit separately so it can be reverted alone.

### Task 11: Full verification and release preparation

- [ ] Regenerate types for staging only and confirm the diff to `lib/supabase/types.ts` is additive (`analytics_events`, `cron_heartbeats`, `tournaments.is_test`, the views); if unrelated churn appears, keep only the additive hunks.
- [ ] Run, unpiped: `npx vitest run`, then `npm run lint`, then `npm run build`. Record the results; fix, don't skip, failures.
- [ ] **Replay check on staging:** compare the views with the planning numbers (204 sign-ups, 118 entered, 43 repeat, 15 with 4+, 86 never entered) on a staging copy only if staging holds comparable data; otherwise state plainly that the check could not be done and give the user the exact read-only queries to run against production for the comparison. Differences must be explained by `is_test` and nothing else.
- [ ] Review the diff for: no `select('*')` on `profiles`, no client-supplied `user_id`, no PII in events or heartbeats, service-role-only writes, views not granted to `anon`/`authenticated`, and no behavior change on the six cron routes except the heartbeat.
- [ ] Update `ROADMAP.md` (Phase 0 done/pending items).
- [ ] Push the branch (retry network errors as the session instructions say). Do not open a PR unless the user asks. Give the user the production steps: apply the migration after staging passes; deploy; tick `is_test` on the "DRY RUN" tournament in the admin form (after the plan has inspected what its 8 entrants, matches and `sx_score_events` touched); run the `cron.job` query; set up the uptime monitor; then fill `docs/ops/`.
