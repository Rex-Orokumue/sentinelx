# Admin Speed, Cup Templates, Promo Kit and Payout Timer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Spec:** `docs/superpowers/specs/2026-12-28-admin-speed-and-promo-kit-design.md` (read it first). **Prerequisites:** Spec 0 (growth views, heartbeats, `PLATFORM_TIMEZONE`) built; Specs 1a/1b built (their queue item types) — if not, Tasks 1–2 still work with the item kinds that exist and the new kinds are added when those specs land.

**Goal:** Give staff a ranked Today queue, a payout timer with backup payer and make-good, cup templates with a prize-rule check, a per-cup promo kit and checklist, a finance summary and a calendar.

**Architecture:** A pure `getTodayQueue()` composes the existing queue fetchers with new item kinds and a severity function. One migration adds `tournament_templates`, `tournament_promo_steps`, `platform_settings` and two sponsor columns on `tournaments`. Pure helpers (prize rule, template dates, promo schedule, announcement text, finance aggregation) carry the logic; Server Actions and one new cron route (`payout-watch`) do the writes. The make-good reuses `recordCoinTransaction`.

**Tech Stack:** PostgreSQL/Supabase migration + SQL assertions, Next.js Server Components/Actions/route handlers, Zod, Vitest, next-intl where player-facing (admin pages stay English).

**Hard rules:** as in the 1a plan (session branch; worktree check; staging only; timestamped migration; service-role writes; unpiped `npx vitest run` + `npm run lint` + `npm run build`; no PR unless asked). Money touched: only the idempotent make-good coin credit. **Stop and ask** if a named file/function/column is missing or differently shaped, or a step would touch production data, RLS/grants, auth or money in a way not described here.

---

### Task 0: Preconditions and answers

- [ ] Branch/worktree check. Confirm which of Specs 0/1a/1b are on the branch.
- [ ] Confirm names: `app/[locale]/admin/page.tsx`, `components/admin/StatCard.tsx`, `lib/admin/notification-queue.ts` (`getAdminNotificationQueue`, `fetch*Items`), `lib/admin/notification-copy.ts`, `lib/matches/review-queue.ts`, `lib/admin/nav.ts`, `lib/admin/auth.ts` (`requireStaff`, `requireAdmin`), `lib/admin/staff.ts` (`getNotifiableStaffIds`), `lib/wallet/admin-actions.ts` (`resolveWalletWithdrawal`), `app/[locale]/admin/wallet/page.tsx`, `lib/coins/service.ts` (`recordCoinTransaction`), `components/admin/TournamentForm.tsx`, `lib/tournaments/admin-schema.ts`, `admin-actions.ts`, `app/[locale]/admin/tournaments/new/page.tsx` and `[id]/edit`, `app/[locale]/(public)/tournaments/[slug]/opengraph-image.tsx`, the share-button WhatsApp URL helper (`grep -rn "wa.me" lib components`). Stop and ask on any mismatch.
- [ ] Ask the user the five open questions (spec §10) and record the answers in the spec. Defaults if unanswered: precise promise wording; 200 coins; backup payer = the second admin in `user_roles` the user names; seed templates as listed below; Pidgin text drafted by Claude and reviewed by the user before release.

### Task 1: Pure helpers

**Files:** Create `lib/admin/today.ts`, `today.test.ts`, `lib/tournaments/prize-rule.ts`, `prize-rule.test.ts`, `lib/tournaments/template-dates.ts`, `template-dates.test.ts`, `lib/tournaments/promo-schedule.ts`, `promo-schedule.test.ts`, `lib/tournaments/announcement-text.ts`, `announcement-text.test.ts`, `lib/tournaments/finance.ts`, `finance.test.ts`, `lib/admin/payout-timer.ts`, `payout-timer.test.ts`

- [ ] Failing tests first for each: queue ranking, role filtering, severity boundaries; prize-rule cases (75% edge, sponsor, free cups, zero capacity); template offsets to WAT dates incl. month ends; promo step schedule from registration start/end/first fixture; English and Pidgin text (spots left, prize formatting with `formatNaira`, link with `?src=wa&medium=announce`, line length); finance aggregation (paid vs waived vs refunded, coin discounts, sponsor); `payoutState(requestedAt, now)` returns remaining time and `ok | warn12 | warn20 | overdue`, and `isLate(requestedAt, resolvedAt)`.
- [ ] Implement as pure functions (no I/O), run `npx vitest run lib/admin lib/tournaments`, commit.

### Task 2: Migration and SQL assertions

**Files:** Create `supabase/migrations/<UTC timestamp>_admin_speed_and_promo_kit.sql`, `supabase/tests/admin_speed.sql`; Modify `lib/security/write-paths.test.ts`

- [ ] SQL assertions first (staging only, `ALL_PASSED_ROLLBACK`): templates/promo/settings not writable by `anon`/`authenticated`; staff can read promo and templates, non-staff cannot; promo uniqueness (`tournament_id`, `step_key`); `platform_settings` readable by staff only; `sponsor_amount` default 0 and non-negative CHECK.
- [ ] Migration: `tournament_templates`, `tournament_promo_steps`, `platform_settings`, `tournaments.sponsor_name`/`sponsor_amount` (CHECK `>= 0`), RLS via `public.is_staff()`, no client write grants; a `COMMENT` explaining the sponsor columns are superseded by Spec 4. Extend `write-paths.test.ts`.
- [ ] Apply to staging via `apply_migration` (confirm project id), run assertions, run advisors. Commit.

### Task 3: Today queue

**Files:** Modify `lib/admin/notification-queue.ts` (add fetchers, keep existing exports), `lib/admin/notification-copy.ts` (new types), `app/[locale]/admin/page.tsx`; Create `app/[locale]/admin/today/page.tsx`, `components/admin/TodayList.tsx`, `components/admin/ConfirmWalkoverButton` usage (from Spec 1b), tests; Modify `lib/admin/nav.ts`

- [ ] Failing tests first: `getTodayQueue('moderator')` never includes withdrawals/finance; ordering overdue → due soon → oldest; each kind maps to the right link; empty state; the one-tap actions call the existing server logic.
- [ ] Implement `getTodayQueue(role)` composing the existing fetchers plus: walkover proposals and reports (if 1a/1b present), withdrawals with timer state, cups to close/draw, overdue promo steps and under-filled cups (after Task 6), cadence gaps from Spec 0's `v_cup_cadence`. Keep `getAdminNotificationQueue` untouched for the bell/counters.
- [ ] Page: `await requireStaff()` first; mobile-first list; add the nav entry (`Today`, not admin-only); lead `/admin` with the top five items above the existing `StatCard`s. 375 px check on staging. Commit.

### Task 4: Payout timer, backup payer, make-good

**Files:** Create `app/api/cron/payout-watch/route.ts` (+ test), `lib/wallet/payout-watch.ts` (+ test), `lib/wallet/make-good.ts` (+ test), `app/[locale]/admin/settings/page.tsx` and action (+ tests); Modify `lib/wallet/admin-actions.ts` (+ tests), `app/[locale]/admin/wallet/page.tsx`, `lib/ops/cron-jobs.ts`, `lib/notifications/*`, `lib/admin/nav.ts`

- [ ] Failing tests first: pending withdrawals ≥ 12 h alert all admins once; ≥ 20 h alert the backup payer and all admins once (keys `payout12:{id}`, `payout20:{id}`); moderators are never alerted about money; no alert for resolved items; **make-good**: resolving `paid` more than 24 h after `requested_at` credits the constant amount once (idempotent by `withdrawal_id`, source `payout_make_good`) and sends the apology notification; resolving on time credits nothing; rejection credits nothing; double-resolve is rejected by the existing guard.
- [ ] Implement: the cron route (bearer `CRON_SECRET`, Spec 0 heartbeat, job added to `lib/ops/cron-jobs.ts`); make-good invoked from `resolveWalletWithdrawal` **after** the status update succeeds and **without changing** any wallet debit/refund logic; the wallet page shows timer chips; the settings page (admin-only) edits `payout_backup_admin_id` in `platform_settings`.
- [ ] Document the cron in `docs/ops/cron-jobs.md` for the user to schedule. Commit.

### Task 5: Templates, duplicate and prize-rule check

**Files:** Create `lib/tournaments/template-service.ts`, `template-actions.ts` (+ tests), `components/admin/TemplatePicker.tsx`, `app/[locale]/admin/templates/page.tsx`; Modify `components/admin/TournamentForm.tsx`, `lib/tournaments/admin-schema.ts`, `admin-actions.ts` (+ tests), the new-tournament page

- [ ] Failing tests first: template config validates against the cup schema (minus dates); creating from template + start date yields prefilled form values with correct WAT dates; duplicate keeps settings, resets dates/slug/status to draft and increments the title; archived templates are hidden; non-admins cannot create or archive; the schema/template parity test (fails when a cup field is added without a template decision); sponsor fields validated (`sponsor_name` required when `sponsor_amount > 0`).
- [ ] Implement: picker on the new-cup page, "Duplicate this cup" on the edit page, live prize-rule warning and projected margin in the form (client display of the pure function), sponsor fields persisted through the existing insert/update mapping. Add the four seed templates through the admin UI after release (document values in `docs/ops/`). Commit.

### Task 6: Promo checklist and announcement kit

**Files:** Create `lib/tournaments/promo-actions.ts`, `promo-service.ts` (+ tests), `app/[locale]/admin/tournaments/[id]/promote/page.tsx`, `components/admin/PromoKit.tsx`, `components/admin/PromoChecklist.tsx` (+ tests); Modify the publish path in `lib/tournaments/admin-actions.ts` (+ tests)

- [ ] Failing tests first: publishing a cup creates the default steps once with correct due times; re-publishing doesn't duplicate; only staff can tick/untick a step; ticking records `done_by`/`done_at`; the under-filled cup rule triggers the Today alert; announcement text updates with the live spots-left and prize figures; links carry the campaign tag.
- [ ] Implement the service, kit page (copy buttons are small client components; Share to WhatsApp uses the same `wa.me` pattern as existing share buttons; poster link points to the cup's existing `opengraph-image` route), and the Today alert hooks from Task 3. Commit.

### Task 7: Finance summary and calendar

**Files:** Create `app/[locale]/admin/tournaments/[id]/finance/page.tsx`, `app/[locale]/admin/finance/page.tsx`, `app/[locale]/admin/calendar/page.tsx`, `lib/admin/finance-data.ts`, `lib/admin/calendar-data.ts` (+ tests); Modify `lib/admin/nav.ts`

- [ ] Failing tests first: finance numbers equal fixtures (paid entries, waived entries, coin discounts, refunds/releases, prize pool splits, sponsor, margin); calendar groups by game/week and marks gaps against the cadence rule; money pages call `requireAdmin()`; calendar and Today share one gap function.
- [ ] Implement read-only pages through `createAdminClient()` after the auth check, mobile-first, English admin copy. Commit.

### Task 8: Dashboard measures

- [ ] Add the §9 measures to Spec 0's growth page (promo steps on time, first-48h entries, median request → paid, % within 24 h, make-goods issued, weeks without an announced cup) with tests. Staging only.

### Task 9: Verification and release

- [ ] Unpiped `npx vitest run`, `npm run lint`, `npm run build`.
- [ ] **Money check:** a staging rehearsal of a withdrawal resolved late → exactly one make-good coin transaction and notification; resolved on time → none; re-resolve attempt → no second credit.
- [ ] Diff review: moderators cannot reach money pages or items; no `select('*')` on `profiles`; new tables written only by service role; existing queue exports unchanged; no wallet debit/refund logic edited.
- [ ] Update `ROADMAP.md`; push the session branch; no PR unless asked.
- [ ] Hand the user the production steps: apply the migration after staging passes; schedule `payout-watch` in Supabase (`pg_cron` + `pg_net`, bearer `CRON_SECRET`, every 30 minutes) and update `docs/ops/cron-jobs.md`; set the backup payer; create the four seed templates; publish the next cup through the new flow and tick the checklist for one full cycle before judging it.
