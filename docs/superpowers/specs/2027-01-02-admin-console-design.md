# Admin console: health, operations and customer handling

**Date:** 2027-01-02
**Status:** draft for review (nothing built; docs only)
**Requested by:** Rex, 2027-01-02: "pages that measure site health, database health, services health … an admin console from where we can interface with the database and handle customers effectively and see the overall health and operations of sentinelx in a professional way."

Open questions were answered with the defaults below; each default is written as an assumption in section 9 so Rex can overturn it.

---

## 1. The problem

Today an admin learns that something is wrong when a player complains. What exists, and where it stops:

| Need | What exists now | Gap |
|------|-----------------|-----|
| Is the site up? | `GET /api/health` (public, one word) | Nothing shows it to a human; needs an external monitor that is not yet confirmed. |
| Are scheduled jobs running? | `GET /api/health/cron` (needs `CRON_SECRET`), `cron_heartbeats`, `lib/ops/cron-jobs.ts` | Only readable with curl and a secret. Database-only jobs show as "not monitored". |
| Is the database healthy? | Nothing | No latency, size, or growth view. Production is on Supabase's free plan with **no automatic backups**, so size and "when was the last manual copy" matter. |
| Are outside services working? (Paystack, email, WhatsApp/Termii, push, Supabase Auth) | Nothing | Failures surface only as player complaints. |
| What went wrong on the server? | cPanel/Passenger log files, reachable only by Rex in the terminal | No error list inside the product. |
| Help one customer | `/admin/players/[id]`, `/admin/wallet`, `/admin/account-recovery`, `/admin/messages` | Four separate pages; no single "everything about this person" view; no way to find a player by phone, email or Paystack reference in one box; no record of who looked at or changed what. |
| How is the business going? | `/admin/growth` (rebuilt in PR 17), and on branch `feat/spec-1c`: Today queue, cup finance, calendar | Fine. **This spec does not touch them.** |

## 2. Goals

- One **Operations** page an admin can open on a phone and read in ten seconds: green, amber or red for Site, Database, Scheduled jobs, and each outside service, with one line saying why.
- One **Customers** page: search by username, email, phone or Paystack reference, and see the whole story of that person in one timeline, linking out to the existing tools for any action.
- A **database interface with clear limits**: named, read-only, row-capped lookups and a short list of typed, logged actions. No free SQL box.
- A **staff action log** so every private-data reveal and every console action records who, what, when.
- Ship in small releases; the first one needs **no migration and no database change**.

## 3. Non-goals

- No free-form SQL editor, no table browser that can edit rows, no migration runner. Rex keeps using the Supabase SQL editor for those.
- No new money, wallet, refund, payout, score, bracket, role or permission behavior. Existing actions (`lib/wallet/*`, `lib/admin/player-economy-actions.ts`, `lib/admin/recovery-actions.ts`) stay as they are and are linked to, not copied.
- Nothing from Specs 1a, 1b or 1c (Today queue, cup finance, calendar, templates, `/admin/settings`). No change to `/admin/growth`.
- No third-party monitoring or error-tracking service (cost, and it would receive player data). An external uptime ping on `/api/health` is already in `docs/ops/uptime-and-backups.md`; this spec complements it, it does not replace it.
- No mobile API endpoints and no translations: admin pages are English-only, like `/admin/growth`, so `messages/` does not change (avoids conflicts with 1c).
- No automatic backups. Production stays on the free plan; the console only **reminds** and **records** manual copies (release 3).

## 4. The one decision that matters: how far "interface with the database" goes

Three tiers. The console builds Tier A and B. Tier C is explicitly out.

**Tier A: read-only lookups (default, no approval needed per item).** Each lookup is a named function in code, reviewed in a PR, taking typed parameters, with a hard row cap (200), a 5-second timeout, and an action-log entry. Examples: find a player, a player's full timeline, "paid but not registered", "registrations with no payment reference", "withdrawals waiting over 24h", "cups with suspect dates" (already on the growth page). Adding a lookup is a code change, so it is reviewed and tested. Private columns (`phone`, `whatsapp_number`, email) are masked until an admin clicks **Reveal**, which logs the reveal.

**Tier B: typed, logged actions on low-risk fields (each listed and approved below).** Examples: add a support note, mark a cup as a test cup, correct a cup's start date or status, re-run one named scheduled job, record a manual database copy. Each is a Server Action: role check, zod validation, one row changed, one action-log row. No bulk forms.

**Tier C: never from the console. Needs Rex's explicit decision before any design, and is not in this spec.**
- Any change to money: wallet balances or ledger, refunds, withdrawals, prize payouts, Paystack transfers.
- Any change to auth: emails, passwords, sessions, bans, role grants (`user_roles`), deleting accounts.
- Any change to grants or row-level security, or running migrations.
- Free-form SQL, or editing arbitrary tables or columns.
- Writing `profiles` private columns.

Existing admin tools already cover several Tier C items (wallet, recovery, suspensions). They are untouched; the console links to them.

**Decision for Rex:** approve this split (A and B now, C stays in the Supabase dashboard). If Rex wants a console that can edit money or auth, that is a separate spec with its own review.

## 5. Design

### 5.1 Routes, roles and guards

- `/admin/ops` (Operations), `/admin/ops/database`, `/admin/ops/services`, `/admin/ops/jobs`, `/admin/ops/errors` (release 3), `/admin/customers`, `/admin/customers/[id]`, `/admin/audit` (release 2).
- These names do not collide with 1c's `/admin/today`, `/admin/finance`, `/admin/calendar`, `/admin/templates`, `/admin/settings`. Both branches edit `lib/admin/nav.ts`; expect one trivial merge conflict and resolve it by keeping both entries.
- Every page and action checks the role **server-side** with the same helper the other admin pages use, then reads through `createAdminClient()` (the repo rule for sensitive tables). `force-dynamic`, `no-store`.
- **Admin:** everything. **Moderator:** Operations status board (no database sizes, no service detail), Customers search and timeline with private fields and all money lines hidden, support notes. Moderators cannot Reveal, cannot see the audit log, and cannot run Tier B actions other than notes.
- Never `select('*')` on `profiles`. Never print secrets: the console shows only whether an environment variable is **set**, never its value.

### 5.2 Health checks (`lib/ops/checks.ts`)

A small registry. Each check returns `{ id, label, state: 'ok' | 'warn' | 'down' | 'unknown', detail, latencyMs, checkedAt }`, runs under a 3-second timeout, and all run in parallel. Results are cached in memory for 30 seconds so refreshing the page cannot hammer Supabase or Paystack. Every outside call is a read-only GET; the console never sends an email, message or payment to test a service.

| Area | Checks | Amber when | Red when |
|------|--------|-----------|----------|
| **Site** | process uptime (`process.uptime()`, resets on Passenger restart), Node version, memory use (RSS), build id and build time, server clock against database `now()` | uptime under 5 minutes (just restarted), clock skew over 5 s, RSS over a set limit | skew over 60 s |
| **Database** | round-trip latency; database size (`pg_database_size`) against the free-plan limit (500 MB); largest tables by row count; `analytics_events` row count against `MAX_EVENT_ROWS` (already in `lib/analytics/capacity.ts`); days since the last recorded manual copy (release 3) | size over 70% of the limit, latency over 800 ms, last copy over 14 days | size over 90%, query fails |
| **Scheduled jobs** | reuse `jobStatuses()` from `lib/ops/cron-jobs.ts`; list all 12 jobs with last success and state | any job `waiting` too long | any job `overdue` |
| **Supabase Auth** | `GET {SUPABASE_URL}/auth/v1/health` | slow | fails |
| **Paystack** | authenticated `GET /bank?country=nigeria&perPage=1` (read-only, no balance or customer data) | slow | 401/5xx. 401 reads as "key rejected" |
| **Email** (Resend) | key and `EMAIL_FROM` are set; failure count from our own send log if one exists, else "unknown" | — | key missing |
| **WhatsApp / Termii** | tokens are set; failed sends in the last 24 h taken from the existing notification tables | failures over 10% | tokens missing |
| **Push** (Firebase) | service-account JSON is set and parses (no network call) | — | missing or malformed |

`database size` needs a tiny read-only function (`ops_database_size()`), because the service role cannot call `pg_database_size` through PostgREST. That is a **new function with execute granted to `service_role` only**, so it counts as a grants change and needs Rex's yes (section 8, question 2). Without it, release 1 shows row counts and latency only.

Copy on the page follows the growth page rule: each card says what it measures, what "amber" and "red" mean, and when it was checked (Lagos time, with a relative "2 minutes ago").

### 5.3 Customers (`/admin/customers`)

- One search box. It recognises: username, email, phone (normalised to the stored format), a Paystack reference, or a player id. Results are capped at 20.
- `/admin/customers/[id]` is a **timeline**, newest first, built from tables that already exist: sign-up and confirmation, profile changes that are already recorded, tournament registrations and payment references, match results and disputes, SX Score events (`sx_score_events`), wallet ledger lines, withdrawal requests, notifications sent, account recovery and deletion requests, referrals, and support notes. Each line links to the existing admin page where the action lives (`/admin/players/[id]`, `/admin/wallet`, `/admin/account-recovery`, the tournament's registrations page).
- Header: status (active, suspended, deletion pending), KYC state, SX Score and tier, membership tier. Private fields show as `•••` with a **Reveal** button (admin only) that writes an audit row.
- **Problem finders** (read-only lists, each with a link to the existing fix page): paid entry with no registration, registration with no payment reference, withdrawal pending over 24 hours, and recovery requests waiting. These reuse the queries behind the existing pages where they exist rather than duplicating them.
- **Support notes**: free-text notes per player visible to staff only (Tier B). Players never see them.

### 5.4 Staff action log

New table `admin_audit_log`: `id`, `actor_id`, `actor_role`, `action` (short enum-like text), `target_type`, `target_id`, `detail` (jsonb, no secrets, no private values), `created_at`. Append-only: `service_role` can insert and select; **no grants at all for `anon` or `authenticated`**; row-level security enabled with no policies; no update or delete path. Logged events in release 2: private-field Reveal, each lookup that returns a player, each Tier B action. Retention: kept for 12 months, pruned by a database cron job that also gets a heartbeat row in `docs/ops/cron-jobs.md`.

Retrofitting existing Tier C actions (wallet adjustments, recovery) to write here is **not** part of this spec, because it edits money and auth code; it is question 4 below.

### 5.5 History and errors (release 3)

- `ops_check_results`: a cron route (`/api/cron/ops-checks`, every 10 minutes, with the existing heartbeat wrapper) stores one row per check. The Operations page then shows the last 24 hours as a strip and a 7-day availability percentage. Pruned after 30 days. This also gives Rex a record of "was the site down last night".
- **Errors**: Next's `instrumentation.ts` `onRequestError` hook writes a row to `ops_error_events` (route, HTTP status, error name, a truncated and redacted message, timestamp). No request bodies, query strings, cookies, headers, emails, phone numbers or tokens are stored. A small redaction test covers that. Pruned after 14 days. The page shows counts per route per day and the latest 50.
- **Manual database copy log**: `ops_backup_log` (date, size note, who). The Operations page shows "Last copy: N days ago" and turns amber at 14 days, red at 30 (the free plan has no automatic backup; this is the reminder). It records a date an admin types; it does not take or verify a copy.

### 5.6 Tier B actions (release 4, each needs Rex's yes when built)

| Action | Why | Risk |
|--------|-----|------|
| Add support note | Customer handling | None |
| Mark or unmark a tournament as a test cup | Spec 0 excludes test cups from metrics; today this is a manual SQL step | Changes metrics only |
| Correct a cup's start date or status | The Cup 4 date typo and the stale "registration open" cup came from exactly this | Medium: affects public pages. Guarded: cannot edit a cup with paid entries unless it is `completed`; logged |
| Re-run one named scheduled job now | Recovering from an overdue job without the terminal | Jobs are already idempotent; a job that moves money (`refund-abandoned-coin-discounts`) is **not** offered |
| Record a manual database copy | Backup reminder | None |

Anything not in this table is Tier C.

## 6. Releases (most useful first)

1. **Release 1: Operations status board (read-only, no migration).** `/admin/ops` with Site, Scheduled jobs, Supabase Auth, Paystack, Email, WhatsApp and Push cards; database latency and row counts (no size yet). Reuses `/api/health`, `jobStatuses()` and the heartbeat table. Nav entry (admin and moderator). Fastest value: Rex sees red/green without curl. Files: `lib/ops/checks.ts` (+ test), `app/[locale]/admin/ops/page.tsx`, small `components/admin/StatusCard.tsx`, `lib/admin/nav.ts`, `docs/ops/admin-console.md`.
2. **Release 2: Customers and the action log.** `admin_audit_log` migration, `/admin/customers`, `/admin/audit`, Reveal, support notes. Needs the table (grants reviewed per section 8).
3. **Release 3: History, errors, backups.** `ops_check_results`, `ops_error_events`, `ops_backup_log`, the `ops_database_size()` function if approved, the 10-minute check cron, trend strips.
4. **Release 4: Tier B actions** from section 5.6, one at a time.

Each release follows the repo routine: staging migration first (state the project id, run assertions and security advisors), regenerate `lib/supabase/types.ts` from staging, full tests, lint and a staging build before push, then a doc in `docs/ops` with migrations in order, rollbacks and post-deploy checks. Production migrations and the cPanel upload are run by Rex. Migrations use UTC timestamp filenames; every migration has a rollback in `supabase/rollbacks/`.

## 7. Testing and security checks

- Unit tests with fake clients for every check (ok, slow, failing, timeout) and for the state rules; a test that no check output contains a secret value (env values replaced with sentinel strings and searched for in the rendered data).
- Extend `lib/security/write-paths.test.ts` so the new tables have no `anon`/`authenticated` write or read grants, and add a test that every `/admin/ops`, `/admin/customers` and `/admin/audit` page and action calls the role helper first.
- Staging assertions for each migration: the tables exist, RLS is enabled, `anon` and `authenticated` cannot select, insert, update or delete, `service_role` can insert and select, and the prune job is scheduled. Run the Supabase security advisors before and after.
- Moderator access test: a moderator session gets no private values, no money lines and a redirect from `/admin/audit`.
- Lookup tests: the row cap and the 5-second timeout apply; a search string with SQL characters or `%` is treated as data.
- Privacy: the audit `detail` never stores a revealed value, only which field was revealed. Lookups for minors use the same masking; the privacy notice needs one added line that staff access is logged (wording to Rex, section 8, question 6).

## 8. Questions for Rex (each has a default already assumed)

1. **Database limits (section 4).** Default: Tier A and B only; Tier C stays in the Supabase dashboard.
2. **`ops_database_size()` function** (service-role-only execute). Default: yes, included in release 3; release 1 ships without it. A grants change, so it needs Rex's yes.
3. **Moderators:** see the status board and the customer timeline with private and money lines hidden. Default: as in 5.1.
4. **Retrofit the audit log into existing wallet and recovery actions.** Default: **not in this spec**; raise as its own small job after release 2, because it edits money and auth code.
5. **External calls in checks** (Paystack bank list, Supabase auth health). Default: yes, read-only GETs, cached 30 s.
6. **Privacy notice line** saying staff access to player data is logged. Default: add one sentence in release 2, wording approved by Rex.
7. **Alerts.** Default: the console only shows status; no push or WhatsApp alert. The external uptime monitor in `docs/ops/uptime-and-backups.md` is the alarm. A staff alert when a check turns red is a possible release 5.

## 9. Assumptions written in

- The cPanel Node process can reach `api.paystack.co` and the Supabase project (it already does for payments and the database).
- Free-plan limits: 500 MB database size. Confirm on the Supabase dashboard before the amber and red thresholds are fixed.
- "Customers" means players; there are no separate business accounts.
- Admin pages are English only; times are shown in Africa/Lagos using the existing `lib/format.ts` helpers.
- Spec 1c may merge first; this spec's files do not overlap with its, apart from `lib/admin/nav.ts` and possibly `lib/supabase/types.ts` (regenerated, never hand-merged).
- Two names may still change before build: the nav label "Operations" and the route `/admin/ops`.
- Existing Spec 0 data-quality problems (cup dates, stale statuses) stay on `/admin/growth`'s Data checks panel; the console links to it rather than repeating it.
