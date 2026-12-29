# Intergroup league format (DLS 10 vs 10 Challenge) — design

**Date:** 2026-12-30
**Status:** draft for review (nothing built)
**Independent of the rebuild specs 0–4.** It touches different code and should ship on its own branch from `main`.

---

## 1. The problem

A competition needs to start within one to two weeks: two groups of 10 players, every player faces all 10 players of the **other** group one-on-one (100 matches, 10 per player), 3 points for a win, 1 for a draw, 0 for a loss, and one **General League Table** across all 20 players decides the overall ranking. Entry is free; prizes are funded by the organiser or a sponsor.

Verified in the repo:

1. **The only league format is `round_robin`** (`tournaments.format`, migration `072_fc_mobile_and_round_robin.sql`). `generate()` in `lib/tournaments/bracket-admin-actions.ts` creates one group named "League Table", puts every entrant in it and calls `roundRobinPairs()` (`lib/tournaments/draw.ts`), which pairs **everyone with everyone**: 190 matches for 20 players, not 100.
2. **There is no notion of "side" or "group of origin"** for a registration, so nothing can say who belongs to which party.
3. **No admin tool creates or deletes an individual match.** The only way to get 100 matches from a normal league is a hand-written database statement that removes 90 same-side matches.
4. **Three places in code branch on `format === 'round_robin'`**: `lib/matches/verify-actions.ts` (a table-decided tournament completes when its last match is confirmed), `lib/matches/season-points.ts` (season points from the final table) and `lib/tournaments/bracket-view.ts` (no projected knockout). `lib/tournaments/champions.ts` documents the same rule in a comment. The public tournament page and `components/admin/TournamentForm.tsx` show the format label.
5. Standings (points, wins, draws, losses, goals for/against) are computed per group by `recomputeGroupStats`; one group holding all 20 players therefore gives a general table with no new standings code. `sortStandings()` defines the tiebreak order: points per game played, then goal difference, then goals scored. It applies **no head-to-head**. (`resolveChampion()` in `champions.ts` uses head-to-head only to name a champion when first and second are level on all three.)

## 2. Goals

- An admin can create a cup in a new **`intergroup`** format, assign each entrant to **Side A** or **Side B**, and generate exactly the cross-side matches, in matchdays, with one general league table.
- Everything downstream (results, disputes, check-in, no-shows, notifications, standings, champion, season points and placement coins/XP, share cards) works as it does for a round-robin cup. League cups credit **no prize money** automatically; the organiser credits winners by hand (§4G).
- Public pages show which side each player belongs to and how each side is doing in total.
- No outside person gets staff powers.

## 3. Non-goals

- Team-vs-team scoring beyond showing the sides' point totals (no separate team table, no team prizes).
- More than two sides, or sides of different games.
- Automatic recruiting, invitations or captains as a role (that is the host feature in Spec 3).
- Changing the existing `round_robin` or `group_knockout` behaviour.
- Scheduling UI changes: matchday dates come from the existing round-start-date and gap settings.

## 4. Design

### A. Data

- `tournaments.format` CHECK gains `'intergroup'` (new timestamped migration; the constraint is dropped and recreated as in migration 072).
- `tournament_registrations.side text NULL CHECK (side IN ('a','b'))`. Private to staff (the table is already own-row/staff-readable); **written only by the service role**, consistent with the repo's sensitive-table rule. Add the column name to `lib/security/write-paths.test.ts` expectations if that test enumerates columns.
- Optional: `tournaments.side_a_name text`, `side_b_name text` (display names such as "Sentinel X" and the other party's group name), nullable, default "Group A" / "Group B".

### B. Pairing (pure function)

`crossGroupPairs(sideA: string[], sideB: string[]): { matchday: number; a: string; b: string }[]` in `lib/tournaments/draw.ts`.

For `n = |A|`, `m = |B|`: produce every A×B pair exactly once, arranged so that no player appears twice in one matchday.

- When `n = m`: matchday `r` (0-based) pairs `A[i]` with `B[(i + r) mod n]`; `n` matchdays of `n` matches.
- When `n ≠ m`: use `max(n, m)` matchdays; in matchday `r` pair `A[i]` with `B[(i + r) mod max]` and skip indexes beyond the shorter side (those players rest that matchday); every pair still occurs once.
- Deterministic for a given input order; the generator shuffles/seeds the order before calling it (as the existing draw does) so that matchday order isn't predictable from registration order. Tests pin the algorithm, not the shuffle.

### C. Generation

In `generate()` (`lib/tournaments/bracket-admin-actions.ts`), add a branch for `format === 'intergroup'` next to the `round_robin` branch:

1. Refuse to generate unless every **active** entrant has a side and both sides are non-empty (clear error message listing unassigned usernames). Unequal sides are allowed; show a warning on the admin page.
2. Create **one** group named "General League Table", insert all entrants as memberships (solo entrants only; `entry_unit = 'squad'` is rejected for this format).
3. Insert matches from `crossGroupPairs()` with `round: 'group'`, the single `group_id`, `status: 'scheduled'`, and a `scheduled_at` per matchday: the round-start date plus `matchday × gap` days (reuse `nextRoundScheduledAt` and the existing `is_full_day` convention; read how it computes the gap before copying it).
4. No knockout is generated.

`closeRegistration`/`generateBracket`/`publishBracket` stay the same flow. The "move player to group" admin action does not apply and is hidden for this format (the single group has nothing to move to); moving a player between **sides** is a side edit before generation, and is blocked after the bracket is published.

### D. One helper for "table-decided" formats

Add `isLeagueTableFormat(format)` returning true for `'round_robin'` and `'intergroup'` (`lib/tournaments/formats.ts`). Replace the three code checks (`verify-actions.ts`, `season-points.ts`, `bracket-view.ts`) and the two UI label sites with it or with an explicit `intergroup` label ("Intergroup league"). `champions.ts` needs no logic change; update its comment.

### E. Admin: sides

- On the tournament's registrations page, for `intergroup` cups only: a **"Assign sides"** panel with two paste boxes (usernames, one per line) that sets `side` on matching active registrations, reports names it couldn't match, and a per-row selector for corrections. Server action: `requireStaff()` → service role → exact-username lookups with an explicit column list (no `select('*')` on `profiles`).
- Counts per side and unassigned entrants shown at the top; the "generate" button is disabled with the reason while sides are incomplete.
- The create/edit form offers the new format and the two side names.

### F. Public display

- League table rows show a small **"A" / "B"** badge (colour + letter, not colour alone) with the side's name in the legend.
- Above the table, a **side totals banner**: total points for each side from the single group's memberships ("Sentinel X 142 : 128 Other group"), computed in the server component; hidden when no matches are confirmed.
- Fixtures list shows the opponent's side badge. Nothing else changes.
- Player profiles and share cards are unchanged.

### G. Entry, prizes, money

- **Free entry** (registration fee 0): the existing free-entry path creates a registration without payment; waiver and match-day consent line behave as today.
- **League cups do not credit wallets automatically.** When the last match of a table-decided tournament is confirmed, `verify-actions.ts` marks it completed and runs `awardSeasonPoints()` (placement coins, XP, achievements; season points only if the cup has a season). Cash prizes are credited only off a knockout `final` or third-place match, which a league cup never has.
- **Prizes are credited by hand:** after the cup finishes, an admin credits each winner with the existing admin wallet credit. No automatic prize payment is built. The organiser must make sure the prize money exists before publishing.
- **Level players:** players level on points per game, goal difference and goals scored have no real order; the table (and so their placement coins) lists them arbitrarily. A decider match, organised by the admin, settles any prize place.
- No change to withdrawals (still manual).

### H. Outsiders helping

The other group's leader should **not** receive a moderator or admin role: those roles expose every cup, every player and every payout tool. They act as an informal captain: they send their players the cup link and a username list, and a platform admin assigns sides. When the host feature (Spec 3) exists, they can be a vetted host.

## 5. Security, privacy, compatibility

- No new public data: `side` is staff-readable only; the public pages expose only the badge/name for a player already shown in the table.
- Writes to `side` are service-role Server Actions after `requireStaff()` and a check that the tournament is `intergroup` and still `registration_closed` (not published).
- RLS and grants unchanged, apart from the new column inheriting the table's policies; the migration is staging-first, applied to production by the user.
- Existing `round_robin` and `group_knockout` cups are untouched; the new format value is rejected by older code only if an old deployment reads a new row, which cannot happen because the cup is created after the new deployment.
- Mobile app: inactive. If it later lists tournaments, the new format string must be added to its enum; note in the follow-ups.

## 6. Testing

- Unit: `crossGroupPairs` (10 vs 10 → exactly 100 distinct cross-side pairs; 10 per player; one per matchday per player; no same-side pair; 10 matchdays; unequal sizes (10 vs 8, 1 vs 5); one-sided input rejected; deterministic), `isLeagueTableFormat`, side-assignment parsing (case, whitespace, duplicates, unknown names, a name on both lists).
- Service tests with mocked clients: generation refuses with unassigned or one-sided entrants; creates one group, N memberships, 100 matches, correct `scheduled_at` per matchday; squad entry rejected; side edits blocked after publish; non-staff rejected.
- Behaviour tests: a confirmed draw gives 1 point each; completing the last match completes the tournament once and credits no wallet; the champion resolves from the general table (including a tie the tiebreaks can't separate returns null as today); season points run once.
- SQL assertions on staging (`supabase/tests/intergroup.sql`): the format CHECK accepts `intergroup` and still rejects other values; `side` CHECK; `anon`/`authenticated` cannot write `side`.
- Staging rehearsal: 20 throwaway accounts, free cup, assign sides by pasted lists, close registration, generate, publish, confirm results including a draw and a no-show, check the table and the side banner, finish and check champion and placement coins, then credit a prize by hand.
- `npx vitest run` (unpiped, excluding `.worktrees/`), `npm run lint`, `npm run build` against staging settings.

## 7. Rollout and fallback

1. Build on its own branch from `main`; migration to staging; rehearsal; the user reviews and applies the migration to production by hand, then deploys through the normal `main` workflow.
2. The user creates the cup, shares the link with both groups, assigns sides from the two lists, closes registration, generates and publishes.
3. **Plan B** if the build slips past the registration window: run a normal `round_robin` league and remove the 90 same-side matches with one reviewed SQL statement (the plan's appendix gives the statement shape). Results and the table still work; the side badges and banner are lost.

## 8. Risks

- **Schedule pressure:** 100 matches in about two weeks means each player plays about one match a day. No-shows hurt more than in short cups; set a clear daily deadline and use the existing no-show flow (Specs 1a/1b are not built yet).
- **Other group's sign-ups** may lag; registration must open early enough for 20 accounts to exist before generation.
- **Outsider involvement:** no staff role for outsiders (see §4H).
- **Prize funding:** unfunded prizes credited by hand would create wallet balances the organiser can't pay out; confirm funds first.

## 9. Decisions (answered by the organiser, 2026-12-29)

1. **Length:** 10 matchdays, one per day, each due by the end of that day. Players may play ahead. Note: the match page only accepts a result submission or check-in from the matchday onwards, so a match played early is submitted on its matchday.
2. **Tiebreakers:** keep the existing order (points per game, goal difference, goals scored; no head-to-head). Ties for a prize place are settled by a decider match the organiser arranges.
3. **Side totals banner:** yes.
4. **Prizes:** places, amounts and funder not yet given. Needed before registration opens.
5. **Payment:** the organiser credits winners by hand with the admin wallet credit. No automatic prize payment.
6. **Tournament type and season:** `open`, no season. All 20 players receiving placement coins is accepted.
7. **Side names:** not yet given; "Group A" / "Group B" until they are.
