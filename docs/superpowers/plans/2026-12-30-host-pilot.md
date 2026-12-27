# Community Host Pilot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Spec:** `docs/superpowers/specs/2026-12-30-host-pilot-design.md` (read it first). **Prerequisites:** Specs 0, 1a–1c and 2 built (this plan reuses the Today queue, templates, promo kit, payout timer, finance page, cron heartbeats, the cup header host-badge slot and `?src` tagging). If any is missing, stop and ask which parts to skip.

**Goal:** Let vetted community admins apply, be approved, and run supervised then trusted cups on the platform, with a per-cup ledger and an automatic host share — while hosts can never touch money, results or the prize rule.

**Architecture:** A narrow authorization layer (`lib/hosts/access.ts`, one capability matrix constant, `requireCupAccess()`) that coexists with — and never loosens — `requireStaff()`/`requireAdmin()` and RLS `is_staff()`. Additive migration for `hosts`, `host_applications`, `host_reviews`, `cup_ledger_entries` (append-only) and host columns on `tournaments`. A daily settlement job credits the host share through the existing `creditWallet()`. A separate `/host/**` route group and public `/hosts` pages. All writes by service-role Server Actions after server-side authorization.

**Tech Stack:** PostgreSQL/Supabase migration + SQL assertions, Next.js Server Actions/Components/route handlers, Zod, Vitest, next-intl.

**Hard rules:** as in the 1a plan (session branch; worktree check; staging only; timestamped migration; service-role writes for protected tables; never `select('*')` on `profiles`; unpiped `npx vitest run` + `npm run lint` + `npm run build`; no PR unless asked). **Money and authorization are touched throughout**: every money step reuses an existing primitive, is idempotent by reference and needs staging proof; every host action must fail closed. **Do not** add a `host` value to `user_roles`, change `is_staff()`/`is_admin()`, or loosen any RLS policy. **Stop and ask** if a named file/function/column is missing or differently shaped, or a step would touch production data, RLS/grants, auth or money in a way not described here.

---

### Task 0: Preconditions and answers

- [ ] Branch/worktree check; confirm the prerequisite specs are on the branch.
- [ ] Confirm names: `lib/admin/auth.ts` (`getStaffContext`, `requireStaff`, `requireAdmin`), `lib/tournaments/admin-actions.ts` (`createTournament` uses the RLS client; `openRegistration`, `cancelTournament`, `refundRegistration`), `admin-schema.ts`, `admin-form.ts`, `readiness.ts`, the Spec 1c modules (`lib/admin/today.ts`, templates, promo kit, finance), `lib/wallet/service.ts` (`creditWallet`), `lib/matches/verify-actions.ts` (prize credit and tournament completion), `lib/notifications/*`, `middleware.ts` (admin guard), `lib/security/write-paths.test.ts`, `supabase/migrations/001_initial_schema.sql` (`user_roles`, `is_staff`, `tr_select`), `app/[locale]/(public)/tournaments/[slug]/page.tsx` (host badge slot from Spec 2). Stop and ask on any mismatch.
- [ ] Ask the user the six open questions (spec §10) and record the answers in the spec. Defaults if unanswered: 10% starting offer, 30% cap; hosts see usernames only; the first hosts and supervising moderator are named by the user before Task 12; trusted caps as drafted; `/hosts` public only after the first clean cup; ratings kept.
- [ ] Inventory every server action a host must **not** reach: `grep -rln "requireStaff\|requireAdmin" lib app --include=*.ts --include=*.tsx` and list them in the PR description; this list drives Task 3's regression test.

### Task 1: Pure rules

**Files:** Create `lib/hosts/capabilities.ts`, `capabilities.test.ts`, `lib/hosts/caps.ts`, `caps.test.ts`, `lib/hosts/share.ts`, `share.test.ts`, `lib/hosts/clean-cup.ts`, `clean-cup.test.ts`, `lib/hosts/scorecard.ts`, `scorecard.test.ts`, `lib/hosts/lifecycle.ts`, `lifecycle.test.ts`

- [ ] Failing tests first: the **capability matrix** (every capability × {staff, supervised host of this cup, trusted host of this cup, host of another cup, suspended host, plain player, anonymous}) with unknown capability → deny; caps validation (fee, max players, prize ≤ 75% of expected fees, no sponsor fields from hosts); `computeHostShare(grossFees, bps)` (floor, cap 30%, zero, large values, bps 0); `settlementEligible({status, openDisputes, openReports, finalConfirmedAt, now, refundsOpen})` including the 48-hour boundary; clean-cup evaluator over the checklist inputs; scorecard aggregation; lifecycle transitions (applied→supervised on approval, supervised→trusted only when `clean_cups >= 2` and an admin confirms, any→suspended, suspended→previous status on reinstatement, no skipping).
- [ ] Implement as pure functions; commit.

### Task 2: Migration and SQL assertions

**Files:** Create `supabase/migrations/<UTC timestamp>_hosts_and_cup_ledger.sql`, `supabase/tests/hosts.sql`; Modify `lib/security/write-paths.test.ts`

- [ ] SQL assertions first (staging only, `ALL_PASSED_ROLLBACK`): `anon`/`authenticated` cannot write any new table; `cup_ledger_entries` unique (`tournament_id`,`kind`,`reference`) and has **no UPDATE/DELETE grant** for any application role; `share_bps` CHECK rejects 3001; `hosts.status` CHECK; `host_reviews` one per (cup, player) and only for players who had an active registration (enforced in the service, asserted here with a trigger or FK as designed); staff can read, non-staff cannot read `hosts` private fields; `tournaments.host_id` FK; `is_staff()` unchanged for a host-profile user (a host's profile has no staff role).
- [ ] Migration per spec §4A (copy the exact column lists; add indexes on `tournaments(host_id)`, `cup_ledger_entries(tournament_id, created_at)`, `hosts(status)`); RLS enabled on all new tables; policies: staff read; **no** public policies (public data goes through server functions); `REVOKE UPDATE, DELETE ON cup_ledger_entries FROM PUBLIC, anon, authenticated, service_role` and a comment explaining corrections are `adjustment` rows. Add `host_slug` handling if needed. Extend `write-paths.test.ts`.
- [ ] Apply to staging via `apply_migration` (confirm the project id every call); run the assertions and the security advisors; fix warnings. Commit.

### Task 3: Authorization layer and regression test

**Files:** Create `lib/hosts/access.ts`, `access.test.ts`, `lib/hosts/context.ts`, `context.test.ts`, `lib/hosts/admin-actions-guard.test.ts`

- [ ] Failing tests first: `requireCupAccess(tournamentId, capability)` returns staff context for staff; host context only for the cup's own non-suspended host with an allowed capability; denies everything else with a redirect/throw consistent with `requireStaff()` (no information leak about whether the cup exists); a suspended host is denied immediately (no cache).
- [ ] Write the **regression test** `admin-actions-guard.test.ts`: from the Task 0 inventory, import each admin server action module, call each exported action with a mocked session of a *host-only* user (no `user_roles` staff row), and assert it is rejected before any database write; the test fails when a new `*admin-actions.ts` file appears without being added to the list (so future specs can't forget).
- [ ] Implement `access.ts` (service-role lookups, explicit column lists, no `select('*')`), keep `lib/admin/auth.ts` unchanged. Commit.

### Task 4: Application, review and lifecycle (staff side)

**Files:** Create `lib/hosts/apply-actions.ts`, `apply-service.ts`, `admin-actions.ts` (+ tests), `app/[locale]/host/apply/page.tsx`, `components/hosts/ApplyForm.tsx`, `app/[locale]/admin/hosts/page.tsx`, `app/[locale]/admin/hosts/[id]/page.tsx`, `components/admin/HostReviewPanel.tsx`; Modify `lib/admin/nav.ts`, Spec 1c's Today queue (host applications, host flags), notifications, messages

- [ ] Failing tests first: only signed-in players apply; one application per profile; fields validated (URLs, lengths); slug generated and unique; agreement version recorded; approve/reject/suspend/reinstate/promote are **admin-only** and write `reviewed_by/at` + note; approval sets `share_bps`, assigns `supervisor_id` on future cups, status → `supervised`; promotion to `trusted` refuses at `clean_cups < 2`; each transition notifies the host.
- [ ] Implement the application page (mobile-first, honest copy, placeholder agreement text clearly marked "pending legal review") and the admin screens (list by status, detail with application evidence, actions). Add the Today item "Host applications to review". Commit.

### Task 5: Host cup creation and publishing

**Files:** Create `lib/hosts/cup-actions.ts`, `cup-service.ts` (+ tests), `app/[locale]/host/cups/new/page.tsx`, `components/hosts/HostCupForm.tsx`; Modify `lib/tournaments/admin-schema.ts` only if needed (do **not** loosen existing behavior), the publish path (`lib/tournaments/admin-actions.ts` `openRegistration` and `readiness.ts`) via a new wrapper rather than a permission change

- [ ] Failing tests first: a host can create only a **draft** from a template on their allow-list; any prize/sponsor field sent by the client is ignored; fee/max-players/prize caps enforced server-side; the cup's `host_id` is the caller's host and `supervised` mirrors the host's status; a supervised host cannot publish (staff must); a trusted host can open registration within caps; a sponsored cup cannot publish without `sponsor_funding` ≥ `sponsor_amount` (needs the ledger from Task 7; until then reject sponsor cups from hosts entirely); `host_share_bps` is snapshotted at publish; staff can always edit/override.
- [ ] Implement via the service role after `requireCupAccess`; keep `createTournament`/`openRegistration` staff-only. Reuse Spec 1c's template picker (host-filtered). Commit.

### Task 6: Host dashboard and the run-the-cup tools

**Files:** Create `app/[locale]/host/page.tsx`, `app/[locale]/host/cups/[id]/page.tsx`, `lib/hosts/dashboard.ts`, `lib/hosts/nudge-actions.ts`, `lib/hosts/flag-actions.ts` (+ tests), `components/hosts/{HostCupCard,NudgeButton,FlagForm,Scorecard}.tsx`

- [ ] Failing tests first: the dashboard lists only the caller's cups; entrant list shows only username, avatar, join time and paid yes/no (assert exact keys); no WhatsApp/payment/real-name fields reachable through any host query; `nudge` sends the existing notification through the platform with a per-fixture rate limit and never returns a number; `flag` creates a staff Today item (extension/removal/cancel requests) and nothing else; promo kit actions use `requireCupAccess('promo')`.
- [ ] Implement as server components + small client buttons; mobile-first; English first, strings in `messages` for fr/pcm later per the plan's i18n rule (check how Spec 2 handled player-facing vs admin strings and follow it). Commit.

### Task 7: Ledger and host share settlement

**Files:** Create `lib/ledger/{append,derive}.ts`, `lib/hosts/settlement.ts`, `app/api/cron/host-settlement/route.ts` (+ tests), a read-only ledger view in `app/[locale]/admin/tournaments/[id]/finance/page.tsx` (Spec 1c); Modify the code paths that record paid registrations, refunds/releases and prize credits to append ledger rows (find with `grep -rn "payment_status: 'paid'\|creditWallet\|refund" lib app --include=*.ts | grep -v test`); Modify `lib/ops/cron-jobs.ts`

- [ ] Failing tests first: every paid registration appends exactly one `entry_fee` row (idempotent reference = registration id; retries and webhook replays don't duplicate); refunds/releases append negative rows once; prize credits append `prize_payout` once; **`cup_ledger_entries` totals equal the sum of registrations** for a fixture cup; settlement credits the host exactly once (reference `host_share:{tournament_id}`) only when eligible; a cancelled cup pays nothing; re-running the job is a no-op; failure mid-way leaves no half state (credit and ledger row in one transaction or the credit's own idempotency makes retry safe — read `lib/wallet/service.ts` and the `wallet_apply` function first and document which).
- [ ] **Money review gate:** list each place money moves or is recorded, the reference key used, and the staging evidence. Stop and ask before touching the Paystack webhook fan-out (`app/api/paystack/webhook/route.ts`): add the ledger append after the existing registration confirmation, never before, and never able to fail the webhook.
- [ ] Add the `host-settlement` cron route (bearer `CRON_SECRET`, Spec 0 heartbeat, daily); document it in `docs/ops/cron-jobs.md` for the user to schedule. Commit.

### Task 8: Supervision, clean-cup marking, scorecard and suspension

**Files:** Create `lib/hosts/supervision-actions.ts`, `scorecard-data.ts` (+ tests), `components/admin/CleanCupChecklist.tsx`; Modify the admin tournament page and the Today queue

- [ ] Failing tests first: supervisor sees their supervised cups on Today; marking clean/not clean is admin-only, records notes, increments `clean_cups` only once per cup; the checklist shows the computed evidence (overrun, played %, disputes, payout timeliness, promo steps, rating); promotion to trusted suggested at 2 clean cups but applied only by an admin; suspension immediately removes host dashboard actions and public listing; reinstatement restores.
- [ ] Implement; add scorecard fields to the growth dashboard (Spec 0) and the host dashboard. Commit.

### Task 9: Ratings

**Files:** Create `lib/hosts/rating-actions.ts`, `rating-service.ts` (+ tests), `components/hosts/RateHost.tsx`; Modify notifications/messages

- [ ] Failing tests first: only players with an active registration in a completed host cup can rate, once; value 1–5; aggregated output exposes only averages with ≥ 5 ratings; the rate-your-host notification is sent once per entrant after completion (dedupe key).
- [ ] Implement. Commit.

### Task 10: Public pages

**Files:** Create `app/[locale]/(public)/hosts/page.tsx`, `app/[locale]/(public)/hosts/[slug]/page.tsx`, `opengraph-image.tsx`, `lib/hosts/public.ts` (+ tests), `lib/seo/schema/host.ts` (+ test); Modify the cup header (host badge), the sitemap entries, `public/llms.txt`

- [ ] Failing tests first: `getPublicHosts()` returns only `approved|supervised|trusted` hosts and only allow-listed fields (assert exact keys, no profile id, no private notes); the directory is empty-state-safe; suspended/rejected hosts 404; the page flag "public only after the first clean cup" (config constant read from `platform_settings`, Spec 1c) hides the directory until enabled; JSON-LD valid; cup page shows the badge only for approved hosts.
- [ ] Implement with `generateMetadata`, sitemap and `llms.txt` updates (gated by the same flag). Commit.

### Task 11: Notifications, events and measures

- [ ] Add the notification types and copy (three locales) from spec §4G; add `host_slug` to the allow-listed event props (Spec 0) and fire `host_apply_start`/`host_apply_submit`; add the §9 measures (new players per host cup, entries/fill per host cup, on-time fixtures, disputes per host cup, payout timeliness, ratings, admin minutes) to Spec 0's growth page with tests. Staging only.

### Task 12: Verification, rehearsal and pilot release

- [ ] Unpiped `npx vitest run`, `npm run lint`, `npm run build`.
- [ ] **Authorization review:** the Task 3 regression test passes; manually confirm with a throwaway host account on staging that every `/admin/**` URL redirects and every admin server action is rejected.
- [ ] **Money rehearsal on staging:** throwaway host + 6 throwaway entrants; supervised cup through to completion with staff-confirmed results; verify the ledger equals registrations, the host share is credited exactly once after the (test-accelerated) 48-hour rule, and a second job run changes nothing; a cancelled cup pays nothing and refunds match.
- [ ] Diff review: no `select('*')` on `profiles`; hosts never see numbers/payment data; `user_roles` and `is_staff()` untouched; ledger append-only; no host path can write prize/sponsor fields; placeholder legal text flagged.
- [ ] Update `ROADMAP.md`; push the session branch; no PR unless asked.
- [ ] Hand the user the production steps and the pilot runbook: apply the migration after staging passes; schedule `host-settlement` in Supabase (`pg_cron` + `pg_net`, bearer `CRON_SECRET`, daily) and update `docs/ops/cron-jobs.md`; get the host agreement reviewed by the lawyer before the first real host accepts it; approve three hosts one at a time; run two supervised cups each with the named moderator; review the pilot measures before opening applications or the public `/hosts` pages.
