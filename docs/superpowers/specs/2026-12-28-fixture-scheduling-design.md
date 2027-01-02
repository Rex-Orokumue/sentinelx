# Fixture scheduling (agree a time, windowed check-in) — design

**Date:** 2026-12-28
**Status:** draft for review (nothing built)
**Part of:** rebuild plan, Phase 1 (fixture reliability), spec 1a of 1a/1b/1c. Depends on Spec 0 (it measures this). Spec 1b (deadlines, walkovers, confirm-to-play, waitlist) builds on the data model here.

---

## 1. The problem

Players told us what hurts: tournaments overrun because of no-shows and delays, and "not enough happens between rounds". In the code this is one gap: **a match has a day, never a time.**

Verified in the repo:

1. A fixture's `matches.scheduled_at` is midnight WAT of the match day (`lib/tournaments/round-schedule.ts`; `is_full_day`). There is nowhere to record *when* two players will actually play.
2. Check-in is day-level: `canCheckIn()` (`lib/matches/check-in.ts`) only asks "has the match day arrived?", so a player can tap "I'm here" at 00:01 and it proves nothing about showing up for a game.
3. The 1-hour reminder (`app/api/cron/fixture-reminders/route.ts`, `isWithinReminderWindow`) keys off `scheduled_at`, which is midnight — so for full-day matches it effectively fires at ~23:00 the evening before and never near kick-off.
4. Players already coordinate through WhatsApp: the dashboard fixture card shows a "Coordinate on WhatsApp" link to the opponent's number (`components/dashboard/FixtureCard.tsx`, `lib/dashboard/fixtures.ts`). That agreement lives off-platform, so the platform cannot remind anyone, cannot check anyone in against it, and an admin deciding a no-show has no agreed time to point to.
5. There is no consent line about the number being shown, and no way to report or block an opponent from a fixture (a DM block list exists: `dm_blocks`, and `dm_reports`, but nothing is wired to fixtures).
6. The mobile app has its own check-in endpoint (`lib/mobile-api/endpoints/check-in.ts`) and match-centre endpoint, so any change to check-in rules or match payloads reaches the Flutter app.

## 2. Goals

- Two players can agree a kick-off time inside the app, in a few taps, from the Match Room.
- Once a time is agreed, the platform knows it: reminders fire relative to it, check-in opens near it, and admins see it.
- Check-in near the agreed time becomes real evidence of turning up; check-in without an agreed time keeps working as today.
- The opponent-number sharing becomes explicit (consent line) and safe-ish (report/block).
- No behavior change for matches that never use the new feature.

## 3. Non-goals

- Round deadlines, walkover proposals, no-show reports, confirm-to-play, waitlist auto-fill — Spec 1b.
- Admin queues, cup templates, announcement kit, payout timer — Spec 1c.
- Per-player or per-cup timezones: all times are shown and entered in WAT via the single `PLATFORM_TIMEZONE` constant added in Spec 0. (Multi-country is Phase 4.)
- Calendar-file export, in-app chat, or video/stream scheduling.
- Mobile endpoints for proposals (see §8: mobile keeps working unchanged; new mobile endpoints are a later mobile phase).

## 4. Design

### A. Data model (one additive migration)

```sql
-- the proposals themselves
CREATE TABLE public.match_time_proposals (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id      uuid        NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  set_id        uuid        NOT NULL,                  -- the slots offered together share one set_id
  proposed_by   uuid        NOT NULL REFERENCES public.profiles(id),
  slot_at       timestamptz NOT NULL,
  status        text        NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','accepted','declined','withdrawn','superseded','expired')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  responded_at  timestamptz
);
CREATE INDEX ON public.match_time_proposals (match_id, created_at DESC);

ALTER TABLE public.matches ADD COLUMN agreed_at timestamptz;          -- the agreed kick-off
ALTER TABLE public.matches ADD COLUMN agreed_proposal_id uuid REFERENCES public.match_time_proposals(id);
```

- RLS on; SELECT limited to the two sides of the match (players, or the squad roster for team matches) and staff (`public.is_staff()`); **no** write grants for `anon`/`authenticated` — all writes are service-role Server Actions after the caller is verified (CLAUDE.md rule 9; `lib/security/write-paths.test.ts` is extended). `matches` is not one of the six protected tables, but the new columns are written only by the service-role functions below.
- All state changes go through one SQL function per action (`propose_match_times`, `respond_match_time`, `withdraw_match_times`) that locks the match row, checks the caller is a participant, and enforces the rules in §4B atomically (same pattern as `record_manual_invitation_payment` in the Masters plan).
- `agreed_at` is the only new field read by other features (check-in window, reminders, admin). Clearing it (re-negotiation) is allowed until check-in opens.

### B. Rules

- **Who:** either side. For squad (team-vs-team) matches the squad **captain** acts for the side (the captain concept already exists: `squads.captain_id`, `lib/matches/sides.ts`).
- **A proposal set** offers 1–3 slots. Slots must be: in the future by at least 30 minutes; on or after the match's day start (`scheduled_at`); and before the end of the match's window. **Window end in this spec** = `scheduled_at + round_gap_days` days (the existing round gap, default 1). Spec 1b replaces this with an explicit per-round deadline; the function reads the window from one helper (`matchWindow()`), so 1b changes one place.
- **Responding:** the other side accepts exactly one pending slot (sets `agreed_at`, marks the others `superseded`), or declines the set and optionally offers a new set. Offering a new set supersedes any pending set.
- **Limits:** at most 3 sets per match per side (stops endless ping-pong); after that the Match Room tells both players to contact an admin (the admin sets `agreed_at` or a time through the existing match edit).
- **Staff** may set or clear `agreed_at` directly (an admin action with a required note), for players who agreed on WhatsApp.
- **Expiry:** a pending set expires when its earliest slot passes or after 24 hours with no response, whichever is first (cleared lazily when read, no new cron).
- Re-agreement after `agreed_at` is allowed until the check-in window opens; after that the time is locked.
- Matches that are not `scheduled`/`live`, byes, and matches with a null `scheduled_at` cannot be scheduled.

### C. Windowed check-in

`canCheckIn()` gains the agreed-time rule (pure function, unit-tested):

- **No `agreed_at`:** exactly today's behavior (match day reached, status open). Existing matches, mobile clients and unscheduled cups are unaffected.
- **With `agreed_at`:** check-in opens `CHECK_IN_OPENS_BEFORE_MIN = 15` minutes before it and closes `CHECK_IN_CLOSES_AFTER_MIN = 30` minutes after it. Outside the window the error code is new and specific (`check_in_too_early` / `check_in_window_closed`) so the UI can say "Opens at 19:45".
- Check-ins record `checked_in_at` as today; no new column. `checkInVerdict()` and `soleAttendee()` are unchanged — admins and Spec 1b read the same evidence.
- The constants live in `lib/matches/check-in.ts` with the rest of the logic.

### D. Reminders

`fixture-reminders` is changed so that:

- If `agreed_at` is set, reminders go **60 and 15 minutes before `agreed_at`** (two dedupe keys per player/match, built on the existing `reminderKey` pattern), and the window selection uses `agreed_at`.
- If `agreed_at` is null, behavior is exactly today's.
- A **nudge**: if a proposal set has been pending for 12 hours and the responder hasn't acted, the responder gets one notification ("`{name}` suggested times for your {cup} match — pick one"). Once per set. In-app and push first; WhatsApp stays off (per-event cost) unless the player has already opted in to WhatsApp updates.
- New notification types are added to `lib/notifications/*` (`match_time_proposed`, `match_time_agreed`) with copy in the three locales and the push channel `matches_v1` (the compiler enforces channel coverage via `CHANNEL_FOR_TYPE`).

### E. Match Room UI (`/matches/[id]`, participants only)

A "step bar" shows **Agree time → Check in → Play → Submit result**, with the current step highlighted. Above the check-in panel:

- **Agree a time card.**
  - No proposal yet: three suggested slot chips for the window (e.g. evenings at 18:00, 20:00, 21:30 WAT on days still open), tap up to three, **Send to {opponent}**. A "pick another time" option opens a date/time field.
  - Waiting: "You suggested … Waiting for {opponent}" with Withdraw.
  - Received: each slot as a button, **Accept**, or "None work — suggest other times".
  - Agreed: "Kick-off Fri 20:00 WAT", a Change-time link (until the check-in window opens), and the prefilled WhatsApp button that now includes the agreed time.
- **Check-in panel** shows the window ("Opens 19:45") and uses the new error messages.
- All strings in en/fr/pcm. Works at 375 px with large tap targets; no client dependencies beyond what the Match Room already uses.
- The public match page is unchanged for spectators except for showing the agreed kick-off time as the fixture time.

### F. WhatsApp number consent, report and block

- The opponent's WhatsApp number stays visible to the opponent in a shared fixture (decided; it is already so on the dashboard). New:
  - **Consent line** at cup registration (`components/tournament/RegistrationPanel.tsx`) and above the WhatsApp button: "Your opponent can see your WhatsApp number for this match."
  - **Report** (`match_reports`: `id`, `match_id`, `reporter_id`, `reported_id`, `reason_code` in `harassment | spam | inappropriate | other`, `note` ≤ 500 chars, `created_at`, `resolved_at`, `resolved_by`; one open report per reporter per match; service-role writes; staff-readable). A staff queue entry is added to the existing notification queue (`lib/admin/notification-queue.ts`).
  - **Block:** reuses `dm_blocks`. If either player has blocked the other, **neither player's number is shown in the fixture** (proposals in the app still work, because the match must still be played).
  - A small `canShowOpponentNumber()` pure function takes the block relation and a placeholder `hideForMinors` flag (default **false**; the age rule for under-16s is an open legal question and the age band arrives in the "face" spec) so the rule can change without touching UI.
- Numbers are read exactly as today (service role, after verifying the caller is in the fixture); nothing new is exposed through public queries, and profile columns stay private (CLAUDE.md rule 10).

## 5. Security and compatibility

- New tables follow rule 9 (RLS on, SELECT scoped to participants/staff, writes via service role only) and are added to `write-paths.test.ts`.
- Every action first verifies the caller via `getUser()` and participant status (`isMatchParticipant`, captain check for squads) and re-validates inputs with zod server-side; the client is never trusted for the match window or counts.
- Slots are stored as UTC instants; the UI renders WAT through `PLATFORM_TIMEZONE`.
- **Mobile contract:** the existing mobile check-in endpoint calls `performCheckIn()`. With no `agreed_at` it behaves identically. When `agreed_at` is set it may now return a window error; this is additive, but the error codes and the new optional `agreed_at` field on the match-centre payload must be added to the endpoint definitions and `npm run openapi` run, committing `openapi/mobile-v1.json` (CLAUDE.md rule 11). No new mobile endpoints in this spec.
- Reminder changes are gated on `agreed_at`, so unscheduled matches see no difference.

## 6. Testing

- Unit (vitest): `matchWindow()`; slot validation (past, outside window, >3 slots, duplicate slots); proposal state machine (propose → supersede → accept; decline; withdraw; expiry; limit of 3 sets); `canCheckIn()` with and without `agreed_at`, at the exact boundaries (−15, +30 minutes); squad-captain authorization; `canShowOpponentNumber()` truth table (blocked either way, `hideForMinors`).
- SQL assertions (`supabase/tests/fixture_scheduling.sql`, staging only, rolled back): participants only can read proposals; non-participants and `anon` cannot; concurrent accept of two slots yields one `agreed_at`; accepting a superseded set fails; clearing `agreed_at` after the window opens fails.
- Reminder cron test: with `agreed_at`, exactly 60- and 15-minute reminders per player once each; without it, current behavior unchanged (existing `route.test.ts` kept passing).
- Component tests for the Agree-a-time card states. Manual check on a throwaway staging match at 375 px.
- `npx vitest run`, `npm run lint`, `npm run build` before any push; `npm run openapi` for the mobile contract change.

## 7. Rollout

1. Worktree/branch per AGENTS.md; migration with a UTC timestamp name; apply to staging only and run the SQL assertions.
2. Deploy web. The feature is inert until players use it, because it changes nothing without `agreed_at`.
3. Trial it on one live cup (the weekly DLS cup) with the admins reminding players for the first round; watch Spec 0's dashboard for "fixtures with an agreed time" and check-in-near-agreed-time rates (see §9).
4. Production migration is applied by the user after staging passes.

## 8. Risks

- **Adoption:** players may keep agreeing on WhatsApp and never tap the app. Mitigation: the WhatsApp button deep-links to the Match Room, reminders reward having an agreed time, and an admin can set `agreed_at` after the fact.
- **Mobile skew:** the Flutter app does not know about `agreed_at` until it is updated; web-only agreement still works because mobile check-in falls back to the day-level rule only when no time is agreed — **but a time agreed on web would make a mobile check-in outside the window fail with an error code the mobile app doesn't yet map**. The mobile update must ship before the feature is turned on for cups with mobile players, or the window rule is gated by a feature flag (see §10 question 2).
- **Safety:** showing numbers to opponents, some of them minors, is the biggest policy risk; the report/block path and the `hideForMinors` switch exist so a legal answer can be applied quickly.

## 9. Measures (read on Spec 0's dashboard)

Share of fixtures with an agreed time; median hours from fixture creation to agreement; check-ins within the window as a share of agreed fixtures; no-show rate for agreed vs unagreed fixtures; proposals-to-accept ratio.

## 10. Open questions

1. Evening slot suggestions (18:00, 20:00, 21:30): right for your players, or different (e.g. 17:00–23:00 on weekdays, earlier at weekends)?
2. Feature flag: should the windowed check-in rule be switchable per cup (a `tournaments.use_agreed_time` boolean) so it can wait for the mobile app update?
3. Window numbers: check-in opens 15 minutes before and closes 30 minutes after the agreed time — right?
4. Report reasons: is the four-reason list enough for your admins?

### Assumptions taken at build time (2027-01-02, stated defaults; not yet confirmed by the owner)

1. Slot suggestions: 18:00, 20:00 and 21:30 WAT on the days of the match window that are still open.
2. Per-cup flag: added, `tournaments.use_agreed_time boolean NOT NULL DEFAULT false`. It gates only the windowed check-in rule; proposals and reminders work for every cup.
3. Window numbers: check-in opens 15 minutes before and closes 30 minutes after the agreed time.
4. Report reasons: `harassment`, `spam`, `inappropriate`, `other`.
