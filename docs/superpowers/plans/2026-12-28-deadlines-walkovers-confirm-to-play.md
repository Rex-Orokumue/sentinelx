# Deadlines, Walkover Proposals, Confirm-to-Play and Waitlist Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Spec:** `docs/superpowers/specs/2026-12-28-deadlines-walkovers-confirm-to-play-design.md` (read it first). **Prerequisites:** Spec 0 and Spec 1a are built (this plan uses `PLATFORM_TIMEZONE`, cron heartbeats, `matchWindow()`, `agreed_at`, windowed check-in).

**Goal:** Give every fixture a play-by deadline, let players report no-shows, have the sweep propose walkovers for one-tap admin confirmation, and add confirm-to-play with refund-on-release and a waitlist that refills freed spots.

**Architecture:** Additive migration (`matches.play_by` and proposal columns, `match_noshow_reports`, `tournaments.requires_confirmation`, registration confirmation columns, waitlist offer columns). Pure helpers decide deadlines, report eligibility, proposals and the confirmation timeline. Service-role Server Actions and two cron passes (extending `resolve-noshow-matches`, plus a new `confirm-to-play` route) do the writes. Admin confirmation reuses the existing `declareNoShowWinner` / `markBothNoShow` logic untouched.

**Tech Stack:** PostgreSQL/Supabase migration + SQL assertions, Next.js route handlers/Server Actions/React, Zod, Vitest, next-intl.

**Hard rules:** as in the 1a plan (session branch; worktree check; staging only; timestamped migration; service-role writes for protected tables; unpiped `npx vitest run` + `npm run lint` + `npm run build`; `npm run openapi` last if a mobile file changes; no PR unless asked). **This plan touches money** (refunds, paid waitlist conversion): every money step reuses an existing primitive, is idempotent by reference, and needs staging proof before release. **Stop and ask** if a named file/function/column is missing or differently shaped, or a step would touch production data, RLS/grants, auth or money in a way not described here.

---

### Task 0: Preconditions and answers

- [ ] Branch/worktree check; confirm Specs 0 and 1a exist on the branch.
- [ ] Confirm names: `lib/matches/noshow.ts` (`noShowDeadlinePassed`), `lib/matches/noshow-actions.ts` (`resolvePendingNoShowMatches`, `declareNoShowWinner`, `markBothNoShow`), `lib/matches/noshow-eligibility.ts`, `app/api/cron/resolve-noshow-matches/route.ts`, `app/api/cron/fixture-reminders/route.ts`, `lib/tournaments/waitlist-service.ts`/`waitlist-actions.ts`, `lib/tournaments/registrations-admin-actions.ts` (`addSubstitute`), `lib/tournaments/register-service.ts` (`performRegisterForTournament`, capacity check), `lib/tournaments/round-schedule.ts`, `lib/wallet/service.ts` (`creditWallet`), `lib/tournaments/coin-discount-refund.ts`, `lib/admin/notification-queue.ts`, `app/api/paystack/webhook/route.ts`, admin review page `app/[locale]/admin/matches/[id]/review/`. Stop and ask on any mismatch.
- [ ] **Read `lib/tournaments/register-service.ts` and the Paystack webhook fan-out** to learn how an existing `waitlisted` registration row could convert to `active` when a payment succeeds. If it cannot without schema or flow changes beyond this plan, stop and ask before Task 7's paid-cup path (the free-cup path can still ship).
- [ ] Ask the user the spec's five open questions (§10) and record the answers in the spec. Defaults if unanswered: refund to wallet; T−72/−36/−24 h; keep `forfeited` for knockout double no-show; 3-day rounds; no appeal flow in v1.
- [ ] Decide with the user what "T" is for confirm-to-play (the first fixture day vs `tournament_start`), by reading how the admin form and `round_start_date` interact, and write it into the spec.

### Task 1: Pure rules

**Files:** Create `lib/matches/deadlines.ts`, `lib/matches/deadlines.test.ts`, `lib/matches/walkover-proposal.ts`, `walkover-proposal.test.ts`, `lib/tournaments/confirm-timeline.ts`, `confirm-timeline.test.ts`, `lib/tournaments/waitlist-offer.ts`, `waitlist-offer.test.ts`; Modify `lib/matches/scheduling.ts` (1a) and tests

- [ ] Failing tests first for: `computePlayBy(scheduledAt, roundGapDays)`; `effectiveDeadline(match)` (uses `play_by`, else end-of-WAT-day via the existing `noShowDeadlinePassed` semantics so nothing changes for old matches); `canReportNoShow({reporterCheckedIn, opponentCheckedIn, agreedAt, playBy, now})` at every boundary; `deriveWalkoverProposal({checkIns, reports, submissions, status})` for all five evidence cases in spec §4C, plus "result already submitted → null"; `confirmationSchedule(startInstant)` returns T−72/−36/−24; `nextWaitlistOffer(waitlist, now)` (order by `registered_at`, skip expired offers, 12-hour hold).
- [ ] Implement, update `matchWindow()` in `scheduling.ts` to end at `play_by` when present, keep every existing test green, commit.

### Task 2: Migration and SQL assertions

**Files:** Create `supabase/migrations/<UTC timestamp>_deadlines_confirm_to_play.sql`, `supabase/tests/deadlines_confirm.sql`; Modify `lib/security/write-paths.test.ts`

- [ ] SQL assertions first (staging only, `ALL_PASSED_ROLLBACK`): `match_noshow_reports` readable by participants/staff only and not writable by `anon`/`authenticated`; unique (match, reporter); `release_unconfirmed_registration` is idempotent, sets `status='removed'` + `release_reason`, writes the ledger credit exactly once and is not callable by `authenticated`; `confirm_registration` only the owner can confirm, repeat is a no-op; `offer_waitlist_spot` picks the earliest `registered_at`, never offers an already-expired-and-reassigned spot twice; protected-table grants unchanged.
- [ ] Migration: `matches.play_by`, `walkover_proposed_side` (CHECK a/b/none), `walkover_proposed_reason`, `walkover_proposed_at`; `match_noshow_reports`; `tournaments.requires_confirmation boolean NOT NULL DEFAULT false`; `tournament_registrations.confirm_requested_at`, `confirmed_at`, `release_reason`, `offer_expires_at`, `offered_at` (all nullable); SECURITY DEFINER, `search_path`-pinned, service-role-only functions `confirm_registration(p_reg, p_actor)`, `release_unconfirmed_registration(p_reg)` (calls `wallet_apply` for the naira refund by reference `confirm_release:{reg}`; returns coin amounts for the TS layer to refund through the existing coin path, or performs it in SQL if `coin_apply` is an RPC; read `lib/coins/service.ts` first), `offer_waitlist_spot(p_tournament)`. Extend `write-paths.test.ts` for `match_noshow_reports`.
- [ ] Apply to staging via `apply_migration` (confirm project id every call), run assertions, run security advisors, fix new warnings. Commit.

### Task 3: Setting `play_by` and deadline reminders

**Files:** Modify `lib/tournaments/round-schedule.ts` (+ tests), every place fixtures are inserted with `scheduled_at` (find with `grep -rn "scheduled_at" lib/tournaments lib/matches --include=*.ts | grep -v test | grep -i "insert\|nextRoundScheduledAt"`), `app/api/cron/fixture-reminders/route.ts` (+ `route.test.ts`), `lib/notifications/{keys,copy,push-types,channels}.ts`, `messages/{en,fr,pcm}.json`

- [ ] Failing tests first: new fixtures get `play_by = scheduled_at + round_gap_days` (and null when auto-scheduling is off); the reminder pass sends 24 h and 6 h deadline reminders once per player per match, only for unplayed fixtures, never for resolved matches; existing 1 h/60-15 min reminders unaffected.
- [ ] Implement; keep the Spec 0 heartbeat call; add deadline fields to the staff match-edit form (note required). Commit.

### Task 4: No-show reports

**Files:** Create `lib/matches/report-noshow-service.ts` (+ test), `report-noshow-actions.ts` (+ test), `components/match/ReportNoShowButton.tsx` (+ test); Modify the Match Room page, `lib/admin/notification-queue.ts`, notification files, messages

- [ ] Failing tests first: unauthenticated/non-participant rejected; squad matches need the captain; eligibility enforced server-side with `canReportNoShow`; duplicate report returns the existing one; snapshot stored; notifies the reported side and staff once (dedupe keys); reported side's response saves `response_note`.
- [ ] Implement service/action (service-role writes after `getUser()`), the button and the response box, the banner for the reported player, and the staff queue item. Verify at 375 px on staging. Commit.

### Task 5: Walkover proposals in the sweep and admin one-tap

**Files:** Modify `lib/matches/noshow-actions.ts` (+ tests), `app/api/cron/resolve-noshow-matches/route.ts` (+ test), the admin review page/components (`components/admin/DeclareNoShowWinnerForm.tsx` and siblings), the results queue (`lib/matches/review-queue.ts` and its page); Create `components/admin/ConfirmWalkoverButton.tsx` (+ test)

- [ ] Failing tests first: sweep sets a proposal only for matches past their effective deadline with no submission; **never** writes status, scores or SX events; re-run does not duplicate; proposals cleared when a result is later submitted; admin confirm calls the **existing** declare/mark-both functions once (assert via mocks that no new scoring path exists).
- [ ] Implement: deadline now comes from `effectiveDeadline()`; the sweep stores the proposal and notifies staff with the evidence line; the review page and results queue show the proposal and a one-tap confirm that invokes the existing server logic; the older "flagged" alert stays.
- [ ] Keep the Spec 0 heartbeat in the route. Commit.

### Task 6: Confirm-to-play

**Files:** Create `lib/tournaments/confirm-actions.ts` (+ test), `app/api/cron/confirm-to-play/route.ts` (+ test), `components/tournament/ConfirmPlayCard.tsx` (+ test); Modify `lib/ops/cron-jobs.ts` (add the job), `components/admin/TournamentForm.tsx`, `lib/tournaments/admin-schema.ts` (+ tests), admin registrations page, notifications, messages

- [ ] Failing tests first: cron asks for confirmation at T−72 h, reminds at T−36 h, releases at T−24 h (each step once, idempotent); only cups with `requires_confirmation` and solo entry; a confirmed or already-removed entrant is untouched; a release refunds naira exactly once (reference `confirm_release:{reg}`) and returns coins once; the admin can confirm/release manually with a note; a player can confirm only their own registration.
- [ ] Implement the Server Action (owner confirms) and the cron route (bearer `CRON_SECRET`, as siblings), calling the SQL functions; add the form checkbox (default true for paid or invitation-only cups); add the job to `lib/ops/cron-jobs.ts` with its schedule (the user schedules it in `pg_cron`/`pg_net`; document it in `docs/ops/cron-jobs.md`); build the confirm card (also shown on the cup page for the entrant). Commit.

### Task 7: Waitlist while open and automatic offers

**Files:** Modify `lib/tournaments/waitlist-service.ts` (+ test), `waitlist-actions.ts`, `register-service.ts` (capacity branch only, + tests), the registration panel and cup page components, `lib/tournaments/registrations-admin-actions.ts`; Create `lib/tournaments/waitlist-offer-service.ts` (+ test), offer UI

- [ ] Failing tests first: a full open cup offers "Join waitlist" (never takes money); order and position are correct; a released spot sends one offer with a 12-hour hold; free cup accept activates the registration; paid cup accept routes through the existing payment path (per Task 0's finding); expiry passes the offer to the next player; the admin "Offer to first waitlisted" button sends the same offer; manual `addSubstitute` keeps working.
- [ ] Implement in the order: free-cup path first, then the paid path only if Task 0 confirmed the existing payment flow can convert a waitlisted row; otherwise stop and ask. Show "You're #n on the waitlist". Commit.

### Task 8: Dashboard measures

**Files:** New small migration if needed for views; Modify `lib/admin/growth.ts` and the growth page

- [ ] Add the §9 measures (cup duration vs planned, fixtures played before deadline, proposals confirmed vs overridden, confirmation rate, releases and refills, waitlist conversion) with tests. Staging only.

### Task 9: Verification and release

- [ ] Unpiped `npx vitest run`, `npm run lint`, `npm run build`; `npm run openapi` last if any mobile endpoint changed (additive only).
- [ ] **Money review:** list every credit/debit this plan can cause (release refund, coin return, paid waitlist payment); show the staging ledger rows for a rehearsal run; confirm idempotence by re-running the cron.
- [ ] **Rehearsal on staging:** two throwaway players, agreed time, nobody shows, sweep proposes, admin confirms, standings and bracket advance correctly; and a confirm-to-play cup with one unconfirmed entrant, a refund, and a waitlist refill.
- [ ] Diff review: no result is ever written by the sweep; no `select('*')` on `profiles`; protected tables written by service role only; behavior unchanged when `play_by`/`requires_confirmation` are unset. Update `ROADMAP.md`. Push the session branch; no PR unless asked.
- [ ] Hand the user the production steps: apply migration after staging passes; schedule the new `confirm-to-play` cron in Supabase (`pg_cron` + `pg_net`, bearer `CRON_SECRET`), update `docs/ops/cron-jobs.md`; enable proposals for the next weekly DLS cup; enable confirm-to-play on one paid cup first and watch the first release run live.
