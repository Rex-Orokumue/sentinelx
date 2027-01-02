# Intergroup league release

Two sides, every player meets every player on the other side once, one general
league table. Design: `docs/superpowers/specs/2026-12-30-intergroup-league-design.md`.

## Release order

Do these in this order. The new code reads the new columns, so the migration
goes first; the old code ignores them.

Before step 2, check that `20270101120000_tournament_accepts_coins.sql` (already
on `main`, the SX Coins toggle) is applied to production. Registration and the
tournament page read `accepts_coins`, so deploying without it breaks both.

1. **Apply the migration to production by hand** (Supabase SQL editor, project
   `itxubrkbropttfdackmi`): `supabase/migrations/20261229060241_intergroup_league.sql`.
   It is already applied to staging. Do **not** run `supabase/tests/intergroup.sql`
   on production.
2. Merge `feat/intergroup-league` and deploy through the normal `main` workflow.

**Rollback:** deploy the previous version, then run
`supabase/migrations/rollback/20261229060241_intergroup_league_rollback.sql`.
It refuses, changing nothing, while any cup still has the intergroup format, and
it discards side assignments and side names.

## Creating the cup

1. **Admin → Tournaments → New.** Format **Intergroup league (two sides, table
   only)**, entry unit solo, type **Open** with no season, registration fee
   **0**, max players 20.
2. Set both side names (blank shows "Group A" / "Group B").
3. Enter the prize pool and places shown to players, and confirm the money
   exists. **Prizes are not paid automatically.**
4. Put the player rules below into the rules box, then open registration.

## Assigning sides and generating

1. **Admin → the cup → Registrations.** Paste each side's usernames into its
   box, one per line, and press **Assign sides**. Names that don't match anyone
   registered are listed; fix single players with the dropdown beside each name.
2. Wait until "No side: 0".
3. **Bracket page:** set the round start date (first matchday) and **Days between
   rounds = 1**, then **Close registration & generate bracket**.
4. Check the preview: 10 v 10 gives 100 matches over 10 matchdays.
5. **Publish.** If anyone's side or entry changed after the draw, publishing is
   refused until you re-roll. After publishing, sides are locked. A substitute
   takes the side of the player they replace.

## After the first matchday

- Each player had one match; results confirmed show in the table.
- The banner shows both sides' points, and every row and fixture has its A/B badge.
- Unplayed matches are flagged after midnight; resolve them that day.

## If a player drops out

The cup completes only when **every** match is confirmed.

- **Replace them:** disqualify the player first (this costs them 50 SX Score),
  then add the substitute, who takes the same side. The side keeps the points
  already won.
- **No replacement:** decide each of their remaining matches as a no-show, one by
  one. A walkover counts as 1-0.

## Finishing and paying prizes

- The cup completes when the last match is confirmed. All players get placement
  coins then (500 for first down to 10); the top eight also get XP.
- **Admin → Wallet:** credit each winner by hand, third place included. The
  matches page has no "credit third place" form for a league cup.
- The table ranks by **points per game**, so a substitute who wins their only
  match ranks first. Before the cup starts, tell players the minimum number of
  matches needed for a prize, and apply it when you pay. The app does not, and
  placement coins follow the table.
- Players level on points per game, goal difference and goals scored have no real
  order. Settle any prize place with a decider match you organise. It is outside
  the cup, so it changes neither the table nor the placement coins.

## Rules to tell players

- **Mutual no-show:** if neither player shows and an admin closes the match as a
  mutual no-show, it is recorded as a 0-0 draw: **each player gets 1 point** and
  **each player loses 100 SX Score**.
- **Playing early:** play on the matchday, or agree to play earlier and submit
  the result on the matchday. The match page only accepts it from then. Keep the
  screenshot and recording.
- **Ties for a prize place** are settled by a decider match.

## Plan B (if the build slips)

Run a normal `round_robin` cup, generate and publish it **before any result is
entered**, then remove same-side matches. Count first (expect 90 for 10 v 10):

```sql
select count(*) from public.matches m
where m.tournament_id = '<TOURNAMENT_ID>'
  and ((m.player_a_id = any ('{<SIDE_A_IDS>}'::uuid[]) and m.player_b_id = any ('{<SIDE_A_IDS>}'::uuid[]))
    or (m.player_a_id = any ('{<SIDE_B_IDS>}'::uuid[]) and m.player_b_id = any ('{<SIDE_B_IDS>}'::uuid[])));
```

Run the same condition as a `delete` only if the count is exactly 90 and no match
in the cup has been played. Side badges and the banner are not available.
