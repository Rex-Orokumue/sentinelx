# Intergroup League Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Spec:** `docs/superpowers/specs/2026-12-30-intergroup-league-design.md` (read it first). **Independent of rebuild Specs 0–4.** Work on a **new branch created from `main`**, not on the Spec 0 branch, so this can ship alone and first.

**Goal:** Let an admin run a free cup in a new `intergroup` format: two sides, every player faces every player on the other side exactly once, matchdays with no player twice per day, one general league table, side badges and a side-totals banner. Target: usable by the date the user needs for the DLS 10 vs 10 Challenge (about 5 days of work, then registration).

**Architecture:** One new `format` value, one nullable `side` column on registrations, one pure pairing function, one new branch in the existing `generate()`, one shared `isLeagueTableFormat()` helper replacing three string checks, an admin "Assign sides" panel, and small display additions. Everything else (standings, results, disputes, check-in, prizes, champion) is reused unchanged.

**Tech Stack:** Next.js 14 Server Actions/Components, TypeScript, Zod, Supabase (Postgres), Vitest.

**Hard rules:** develop on the new branch; DB work on staging only (confirm the project id before every migration call: staging is `ofxmoxpvwbemfouaowoa`, production is `itxubrkbropttfdackmi` and must never be targeted); timestamped migration name; `side` is written only through service-role Server Actions after `requireStaff()`; never `select('*')` on `profiles`; unpiped `npx vitest run` (excluding `.worktrees/`) + `npm run lint` + a staging `npm run build` before every push; no pull request or merge unless the user asks; commit after each task. **Stop and ask** if a named file/function/column is missing or differently shaped, or a step would touch production, RLS/grants, auth or money in a way not described here.

---

### Task 0: Preconditions and answers

- [ ] Confirm which branch you are on and create `feat/intergroup-league` from `origin/main`. Run `git status`; leave unrelated untracked files alone and never commit them.
- [ ] Confirm names: `lib/tournaments/bracket-admin-actions.ts` (`generate`, `closeRegistration`, `generateBracket`, `publishBracket`, `nextRoundScheduledAt`), `lib/tournaments/draw.ts` (`roundRobinPairs`, `snakeDistribute`), `lib/tournaments/admin-schema.ts` (`format` enum), `lib/tournaments/formats.ts`, `lib/matches/verify-actions.ts` (round_robin completion), `lib/matches/season-points.ts`, `lib/tournaments/bracket-view.ts`, `lib/tournaments/champions.ts`, `lib/tournaments/standings.ts` (`sortStandings`), `components/admin/TournamentForm.tsx`, `app/[locale]/(public)/tournaments/[slug]/page.tsx`, `app/[locale]/admin/tournaments/[id]/registrations/page.tsx`, `lib/security/write-paths.test.ts`, migration `072_fc_mobile_and_round_robin.sql`. Stop and ask on any mismatch.
- [ ] Read `sortStandings()` and report the exact tiebreak order and whether head-to-head applies. Read the free-entry path (`lib/tournaments/register-service.ts`) and confirm a registration fee of 0 skips payment and activates the registration. Read `nextRoundScheduledAt` and report how matchday dates and gaps are derived.
- [ ] Confirm DLS results allow equal scores (draws) in group matches and that a draw gives 1 point each (existing standings test names the rule).
- [ ] Ask the user the six open questions in spec §9; record answers in the spec. Defaults: 10 matchdays, one per day; existing tiebreak order; banner on; prizes and funding as the user states; tournament type and season as the user states; side names "Group A" / "Group B" until given.

### Task 1: The pairing function (pure)

**Files:** Modify `lib/tournaments/draw.ts`, `lib/tournaments/draw.test.ts`

- [ ] Write failing tests first: 10 vs 10 returns exactly 100 pairs, all distinct, every A paired with every B once; each player appears exactly once per matchday and in 10 matches total; matchday numbers run 0–9; no pair has both players from the same side; 10 vs 8 returns 80 pairs over 10 matchdays with no player twice in a matchday; 1 vs 5 returns 5 pairs; empty side throws or returns an empty list as decided in the spec (decide and test); output deterministic for a given input order; input arrays are not mutated.
- [ ] Implement `crossGroupPairs(sideA, sideB)` as specified (rotation `B[(i + r) mod max]`, skipping indexes beyond the shorter side). Commit.

### Task 2: Format value, helper and the three code checks

**Files:** Modify `lib/tournaments/formats.ts` (+ test), `lib/tournaments/admin-schema.ts` (+ test), `lib/matches/verify-actions.ts`, `lib/matches/season-points.ts`, `lib/tournaments/bracket-view.ts`, `lib/tournaments/champions.ts` (comment only), `components/admin/TournamentForm.tsx`, `app/[locale]/(public)/tournaments/[slug]/page.tsx`, their existing tests

- [ ] Failing tests first: `isLeagueTableFormat('round_robin')` and `('intergroup')` are true, `('group_knockout')` and unknown values are false; the schema accepts `intergroup` and still rejects other strings; the round-robin completion path in `verify-actions.ts` runs for `intergroup` (extend the existing test with an `intergroup` case); season points run for `intergroup`; `bracket-view` projects no knockout for `intergroup`; the page label reads "Intergroup league".
- [ ] Implement: add the helper and replace the three `=== 'round_robin'` checks; add the schema value and form option; label strings. **Do not change `round_robin` behaviour.** Commit.

### Task 3: Migration and SQL assertions (staging only)

**Files:** Create `supabase/migrations/<UTC timestamp>_intergroup_league.sql`, `supabase/migrations/rollback/<same>_rollback.sql`, `supabase/tests/intergroup.sql`; Modify `lib/security/write-paths.test.ts` only if it lists columns; regenerate types for only the changed table

- [ ] Write the SQL assertions first (staging, end with `ALL_PASSED_ROLLBACK`): `tournaments_format_check` accepts `group_knockout`, `round_robin`, `intergroup` and rejects `other`; `tournament_registrations.side` accepts `'a'`, `'b'`, NULL and rejects `'c'`; `anon` and `authenticated` cannot update `side`; existing rows untouched.
- [ ] Migration: drop and recreate the format CHECK as in `072`; `ALTER TABLE public.tournament_registrations ADD COLUMN side text CHECK (side IN ('a','b'))`; add `tournaments.side_a_name`, `side_b_name` (nullable text, max 40). No new grants. Rollback script reverses it.
- [ ] State the target project id (must be `ofxmoxpvwbemfouaowoa`), show the SQL to the user, apply to staging only, rerun assertions to green, run the security advisors, test the rollback once and re-apply. Commit. Regenerate types and keep only the changed columns in the diff.

### Task 4: Side assignment (admin)

**Files:** Create `lib/tournaments/sides.ts`, `sides.test.ts`, `lib/tournaments/sides-admin-actions.ts`, `sides-admin-actions.test.ts`, `components/admin/AssignSidesPanel.tsx`; Modify `app/[locale]/admin/tournaments/[id]/registrations/page.tsx`

- [ ] Failing tests first for the pure parser: usernames split on newlines/commas, trimmed, case-insensitive match, `@` prefix tolerated, duplicates collapsed, a name on both lists is an error, unknown names reported without failing the rest.
- [ ] Failing tests for the action: staff only; only for `intergroup` tournaments; only while registration is closed and the bracket is **not** published; sets `side` through the service role on active registrations of this tournament only; returns the list of unmatched names; a per-row correction action; cannot be called by a moderator on another tournament they don't manage if that distinction exists (follow the existing staff checks, do not invent roles).
- [ ] Implement the panel (two textareas, counts per side, unassigned list, per-row selector) mobile-first. Commit.

### Task 5: Generation

**Files:** Modify `lib/tournaments/bracket-admin-actions.ts`, its test file(s), `lib/tournaments/draw.ts` only if helpers are needed

- [ ] Failing tests first (mock the admin client like the existing generation tests): `intergroup` generation refuses with any active entrant lacking a side (message names the usernames), with an empty side, or with `entry_unit = 'squad'`; with 10 + 10 entrants it creates exactly one group named "General League Table", 20 memberships and 100 matches, all `round: 'group'` and `status: 'scheduled'`, with `scheduled_at` stepping by matchday from the round-start date; regenerating clears the previous bracket (existing `clearBracket`); no knockout rows; `round_robin` and `group_knockout` generation unchanged (existing tests still pass).
- [ ] Implement the new branch next to `round_robin`, shuffling each side with the existing seeding approach before calling `crossGroupPairs`. Hide "Move player to group" for this format on the bracket page. Commit.

### Task 6: Display

**Files:** Modify the tournament page and bracket view components (find with `grep -rn "League Table" app components lib`), `lib/tournaments/bracket-view.ts`; Create `lib/tournaments/side-totals.ts` + test, `components/tournament/SideBadge.tsx`, `SideTotalsBanner.tsx`

- [ ] Failing tests first: `computeSideTotals(memberships, sideByPlayer)` sums points per side, handles missing sides, zero matches, and unequal side sizes; the banner is hidden until at least one match is confirmed; badges render letter plus accessible text (not colour alone); the public data function exposes only username, side letter and side name (exact keys), never registration or payment fields.
- [ ] Implement in server components; table rows get the badge; fixtures show the opponent's side. English first; follow how other strings are localised in these files. Commit.

### Task 7: Rehearsal on staging

- [ ] With 20 throwaway accounts (delete afterwards): create a free `intergroup` cup, register all, paste the two username lists, close registration, generate, confirm 100 matches in 10 matchdays, publish, confirm results including a draw, a walkover/no-show using the existing admin tools, and the last match; verify the general table order, the side banner, the champion, that no wallet is credited automatically, one hand-made prize credit, and placement coins/XP (once). Record the evidence in the PR description. Delete test data.
- [ ] Unpiped `npx vitest run` (excluding `.worktrees/`), `npm run lint`, staging `npm run build`. Commit.

### Task 8: Release handoff (the user does production)

- [ ] Write `docs/ops/intergroup-release.md`: the migration file and the rollback; the order (apply migration to production by hand, then merge and deploy via the normal workflow); how to create the cup (format "Intergroup league", free entry, dates, side names, prize list); how to assign sides and generate; what to check after the first matchday.
- [ ] Add the Plan B appendix below to that doc.
- [ ] Update `ROADMAP.md`. Push the branch (branch only; no pull request or merge unless the user asks) and report.

---

## Appendix: Plan B (if the build slips)

Run a normal `round_robin` cup, generate and publish it **before any result is entered**, then remove same-side matches. First check the count with a select (expect 90 for 10 vs 10); only then delete. Replace the id lists with the real player ids for each side (look them up by username in the registrations list):

```sql
select count(*) from public.matches m
where m.tournament_id = '<TOURNAMENT_ID>'
  and ((m.player_a_id = any ('{<SIDE_A_IDS>}'::uuid[]) and m.player_b_id = any ('{<SIDE_A_IDS>}'::uuid[]))
    or (m.player_a_id = any ('{<SIDE_B_IDS>}'::uuid[]) and m.player_b_id = any ('{<SIDE_B_IDS>}'::uuid[])));
```

Run the same condition as a `delete` only if the count is exactly 90 and no match in the cup has been played. Side badges and the banner are not available in Plan B.
