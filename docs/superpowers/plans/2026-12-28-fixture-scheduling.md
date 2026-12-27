# Fixture Scheduling Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Spec:** `docs/superpowers/specs/2026-12-28-fixture-scheduling-design.md` (read it first). **Prerequisite:** Spec 0 (Measure and tidy) is built, because Task 1 relies on `PLATFORM_TIMEZONE` from `lib/time/zone.ts` and Task 9 relies on its dashboard.

**Goal:** Let two players agree a kick-off time in the app, open check-in around that time, remind them relative to it, and make sharing WhatsApp numbers explicit with report and block.

**Architecture:** An additive migration adds `match_time_proposals`, `match_reports` and `matches.agreed_at`; three service-role SQL functions (propose, respond, withdraw) enforce the rules atomically. Pure helpers in `lib/matches/scheduling.ts` hold the window and slot rules; Server Actions in `lib/matches/scheduling-actions.ts` verify the caller and call the functions. `canCheckIn()` learns the agreed-time window; the reminder cron keys off `agreed_at`; the Match Room gets an Agree-a-time card.

**Tech Stack:** PostgreSQL/Supabase migration + SQL assertions, Next.js Server Actions and React, Zod, Vitest, next-intl.

**Hard rules (AGENTS.md / CLAUDE.md):** session branch only; check `git worktree list` first; staging only (`sentinelx-staging`, `ofxmoxpvwbemfouaowoa`), never production; timestamped migration name; sensitive tables written by service role only; never `select('*')` on `profiles`; after any mobile endpoint change run `npm run openapi` last and commit `openapi/mobile-v1.json`; run `npx vitest run` (unpiped), `npm run lint`, `npm run build` before pushing; no PR unless asked. **Stop and ask** if a file, function or column named here is missing or differently shaped, or a step would touch production data, RLS/grants, auth or money in a way this plan doesn't say.

---

### Task 0: Preconditions

- [ ] Branch/worktree check as in Spec 0's plan. Confirm Spec 0 is merged or present on the branch (`lib/time/zone.ts` exists).
- [ ] Confirm names: `lib/matches/check-in.ts` (`canCheckIn`, `checkInVerdict`), `check-in-service.ts` (`performCheckIn`), `check-in-actions.ts`, `lib/matches/participant.ts` (`isMatchParticipant`), `lib/matches/sides.ts` (`MATCH_SIDES_SELECT`, captain via `squads.captain_id`), `lib/tournaments/round-schedule.ts`, `app/api/cron/fixture-reminders/route.ts` and `route.test.ts`, `lib/notifications/{keys,copy,channels,push-types,notify}.ts`, `components/match/CheckInPanel.tsx`, `app/[locale]/(public)/matches/[id]/page.tsx`, `components/dashboard/FixtureCard.tsx`, `lib/dashboard/fixtures.ts`, `components/tournament/RegistrationPanel.tsx`, `lib/mobile-api/endpoints/{check-in,match-centre}.ts`, table `dm_blocks`, `lib/admin/notification-queue.ts`. Stop and ask on any mismatch.
- [ ] Ask the user the four open questions in spec §10 (slot times, per-cup flag, window numbers, report reasons) and record the answers in the spec before Task 1. Defaults if unanswered: 18:00/20:00/21:30; **add** the per-cup flag `tournaments.use_agreed_time boolean NOT NULL DEFAULT false` (safer for mobile skew); 15 min before / 30 min after; four reasons.

### Task 1: Pure scheduling rules

**Files:** Create `lib/matches/scheduling.ts`, `lib/matches/scheduling.test.ts`; Modify `lib/matches/check-in.ts`, `lib/matches/check-in.test.ts`

- [ ] Write failing tests first: `matchWindow({scheduledAt, roundGapDays})` returns `{start, end}` (UTC instants; end = start + gap days); `validateSlots(slots, window, now)` rejects <30 min ahead, outside window, duplicates, more than 3, empty; `suggestSlots(window, now)` returns up to 3 future WAT evening slots (use `PLATFORM_TIMEZONE`); `nextState()` for the proposal state machine (propose supersedes pending, accept supersedes the rest, decline, withdraw, expire after 24 h or when the earliest slot passes); set-count limit (3 per side); `canShowOpponentNumber({blockedEitherWay, hideForMinors})`.
- [ ] Extend `canCheckIn()` with an optional `agreedAt` and `now` (keep the existing signature working): with no `agreedAt` the behavior is byte-for-byte today's; with it, open from `agreedAt − CHECK_IN_OPENS_BEFORE_MIN` to `agreedAt + CHECK_IN_CLOSES_AFTER_MIN`; add tests at the exact boundaries and keep every existing test passing. Export the two constants.
- [ ] Implement, run `npx vitest run lib/matches/scheduling.test.ts lib/matches/check-in.test.ts`, commit.

### Task 2: Migration and SQL assertions

**Files:** Create `supabase/migrations/<UTC timestamp>_fixture_scheduling.sql`, `supabase/tests/fixture_scheduling.sql`; Modify `lib/security/write-paths.test.ts`

- [ ] Write the SQL assertions first (staging only, ends `raise exception 'ALL_PASSED_ROLLBACK'`, same pattern as `supabase/tests/chat_5c.sql`): participants (and squad roster members) can SELECT proposals, non-participants and `anon` cannot; non-participants cannot call the functions; double accept leaves exactly one `agreed_at`; accepting a superseded/expired set fails; the 4th set from one side is rejected; clearing `agreed_at` after the check-in window opened fails; `match_reports` dedupe (one open report per reporter per match); `anon`/`authenticated` have no write grants on either table.
- [ ] Write the migration per spec §4A: `match_time_proposals`, `matches.agreed_at` + `agreed_proposal_id`, optional `tournaments.use_agreed_time`, `match_reports`, RLS and grants, indexes, and the functions `propose_match_times(p_match uuid, p_actor uuid, p_slots timestamptz[])`, `respond_match_time(p_match, p_actor, p_proposal, p_action)`, `withdraw_match_times(p_match, p_actor)`, `staff_set_agreed_at(p_match, p_actor, p_at, p_note)`, all `SECURITY DEFINER`, `search_path` pinned, executable by `service_role` only (copy the grant/revoke style of `20261011120000_wallet_atomic_functions.sql`). Functions lock the match row, verify participant/captain, re-check status, window (using `round_gap_days`), limits and expiry.
- [ ] Add the new tables to the server-write-only handling in `write-paths.test.ts`.
- [ ] Apply to staging via `apply_migration` (confirm the project id every call), run the SQL assertions (`ALL_PASSED_ROLLBACK`), run Supabase security advisors on staging, fix new warnings. Commit.

### Task 3: Service and actions

**Files:** Create `lib/matches/scheduling-service.ts`, `scheduling-service.test.ts`, `scheduling-actions.ts`, `scheduling-actions.test.ts`

- [ ] Failing tests first (mock `createClient`/`createAdminClient` as the sibling `check-in-service.test.ts` does): unauthenticated rejected; non-participant rejected; squad match accepted only from the captain; bad slots rejected before any RPC; RPC errors map to generic user messages (no database detail); successful propose triggers one notification to the other side with a dedupe key; accept triggers `match_time_agreed` to the proposer; revalidation calls for `/matches/{id}` and `/dashboard/matches`.
- [ ] Implement `performProposeTimes`, `performRespond`, `performWithdraw` in the service (pure orchestration, injectable clients) and thin `'use server'` actions that call `getUser()` first. Use zod for `matchId`, `slots`, `action`. Staff action `staffSetAgreedAt` uses `requireStaff()` and requires a note.
- [ ] Run focused tests, commit.

### Task 4: Check-in service and mobile contract

**Files:** Modify `lib/matches/check-in-service.ts` (+ test), `check-in-actions.ts`, `lib/mobile-api/endpoints/check-in.ts` (+ test), `lib/mobile-api/endpoints/match-centre.ts`, `openapi/mobile-v1.json` (generated)

- [ ] Failing tests first: `performCheckIn` reads `agreed_at` (and the per-cup flag if added) and returns `check_in_too_early` / `check_in_window_closed` with the right boundaries; with no `agreed_at`, results are identical to today's (keep the existing test file green).
- [ ] Add the two error codes to `CheckInErrorCode`, the web messages (e.g. "Check-in opens at 19:45"), and the mobile endpoint's error mapping (additive). Add an optional `agreed_at` field to the match-centre response schema. Do **not** hand-write routes; use `defineEndpoint()` conventions as the existing files do.
- [ ] Run `npx vitest run lib/matches lib/mobile-api`, then `npm run openapi` last and commit the regenerated `openapi/mobile-v1.json` with the code.

### Task 5: Reminders and notification types

**Files:** Modify `app/api/cron/fixture-reminders/route.ts` (+ `route.test.ts`), `lib/notifications/{keys,copy,push-types,channels}.ts` and their tests, `messages/{en,fr,pcm}.json` as needed

- [ ] Failing tests first: with `agreed_at`, exactly one 60-minute and one 15-minute reminder per player per match (distinct dedupe keys), nothing for matches whose `agreed_at` is more than 61 minutes away; with null `agreed_at`, current behavior (existing assertions unchanged); a proposal pending ≥ 12 h sends one nudge per set; nothing after the set is resolved.
- [ ] Add `reminderKey`-style helpers (`reminder60Key`, `reminder15Key`, `proposalKey`, `agreedKey`) in `keys.ts` (+ `keys.test.ts`); add notification types `match_time_proposed` and `match_time_agreed` to `push-types.ts`, map both to `matches_v1` in `channels.ts` (the compiler enforces coverage), copy in `copy.ts` for en/fr/pcm.
- [ ] Modify the cron query to select on `agreed_at` when present, keeping the heartbeat call added in Spec 0 (do not remove it); add the nudge pass. Run focused tests, commit.

### Task 6: Match Room UI

**Files:** Create `components/match/AgreeTimeCard.tsx`, `components/match/MatchStepBar.tsx`, tests; Modify `components/match/CheckInPanel.tsx`, `app/[locale]/(public)/matches/[id]/page.tsx`, `lib/matches/centre-service.ts` if the page's data fetch lives there

- [ ] Component tests first (states: none, waiting, received, agreed, limit reached, locked). Implement `AgreeTimeCard` (client component using `useFormState` like `CheckInPanel`; slot chips; 375 px first; all strings via `next-intl`, keys added to en/fr/pcm), `MatchStepBar` (Agree time → Check in → Play → Submit result).
- [ ] In `matches/[id]/page.tsx` (read the whole file first; it is long) load the proposals and `agreed_at` for participants only, render the card above `CheckInPanel`, pass the window label to the panel, and show the agreed kick-off as the displayed fixture time for everyone. Do not change spectator-visible data beyond the time.
- [ ] Verify at 375 px against staging data with two throwaway accounts. Commit.

### Task 7: Fixture card and WhatsApp consent, report, block

**Files:** Modify `components/dashboard/FixtureCard.tsx`, `lib/dashboard/fixtures.ts` (+ tests), `components/tournament/RegistrationPanel.tsx`, `app/[locale]/dashboard/matches/page.tsx`; Create `lib/matches/contact-safety.ts` (+ test), `lib/matches/report-actions.ts` (+ test), `components/match/ReportOpponentButton.tsx`; Modify `lib/admin/notification-queue.ts`

- [ ] Failing tests first: `canShowOpponentNumber` honored in `buildOpponentWhatsAppUrl` callers (number withheld when either side blocked the other); report action requires login and participant status, dedupes, and rejects bad reason codes; staff queue shows open reports.
- [ ] Add the consent sentence (three locales) at registration and above the WhatsApp button; the WhatsApp message prefill now includes the agreed time when present. Add Report/Block controls in the Match Room; block writes to `dm_blocks` through a service-role action after verifying the caller; reports write `match_reports`.
- [ ] Add open reports to the admin notification queue and a minimal staff resolve action (resolution note, resolved_at/by). Commit.

### Task 8: Staff controls and per-cup flag

**Files:** Modify the admin match edit screen/action (find via `grep -rn "scheduled_at" components/admin lib/matches/admin-actions.ts`), `components/admin/TournamentForm.tsx`, `lib/tournaments/admin-schema.ts`, `admin-actions.ts`

- [ ] If the per-cup flag was kept in Task 0: schema + form checkbox + actions + tests (admin only). Add the staff "set agreed time" control with a required note calling `staff_set_agreed_at`. Commit.

### Task 9: Dashboard measures and trial

**Files:** Modify Spec 0's views/migration additions via a new small migration if needed (`v_fixture_agreement_weekly`); Modify `lib/admin/growth.ts`, the growth page

- [ ] Add the §9 measures (agreed share, median hours to agree, in-window check-in share, no-show rate agreed vs unagreed) as a view and a card; tests with fixtures. Staging only.

### Task 10: Verification and release

- [ ] Unpiped: `npx vitest run`, `npm run lint`, `npm run build`; `npm run openapi` last if any mobile file changed.
- [ ] Review the diff for: no `select('*')` on `profiles`; no number exposed outside a verified shared fixture; writes only by service role; no behavior change when `agreed_at` is null; mobile contract changes additive.
- [ ] Update `ROADMAP.md`. Push the session branch; no PR unless asked.
- [ ] Hand the user the production steps: apply the migration after staging passes; ship web; keep the per-cup flag off until the mobile app update is released; trial on the weekly DLS cup with admins reminding players in round 1; watch the §9 measures for two weeks.
