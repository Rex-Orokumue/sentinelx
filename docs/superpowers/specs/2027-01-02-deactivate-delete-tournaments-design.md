# Deactivate and delete tournaments

Draft 2027-01-02 for Rex. Defaults below were used for every open question.

**Why:** the Spec 0 dry-run cup is a test, but it still shows on the tournament list and counts in the totals. Admins need a
button, not a database edit.

## Decision: reuse `tournaments.is_test`

"Deactivate" sets `is_test = true`; "Reactivate" sets it back. No migration, no new column, no grant or RLS change.
Reasons: `is_test` is already filtered out of every public surface (lists, home, games, TV, rankings, hall of fame, seasons,
sitemap, player profile stats, community feed, cron rank snapshots, growth figures, Open Graph images, and marks pages
`noindex`), it is already guarded so only admins can change it (`guard_tournament_is_test` trigger), and the edit form
already has the checkbox ("Test cup"). A second state would need the same filters added in ~40 places.

## Behaviour

| Where the cup appears | Deactivated cup |
|---|---|
| Public tournament list, home, games page, TV, community feed and upcoming events | Hidden (existing `is_test` filters) |
| Counts and prize totals (home, rankings, growth) | Left out |
| Sitemap, search engines | Left out; pages are `noindex` |
| Player profiles, hall of fame, rankings, seasons | Its matches and titles are left out |
| Direct link (`/tournaments/<slug>`) | Still opens, so players with a link are not stranded; no share buttons |
| Admin tournament list | Still shown, dimmed, with a "Deactivated" badge and a Reactivate button |
| SX Score, wins, coins, payments, registrations | **Untouched.** Hiding does not undo anything already recorded |

## Rules

- **Deactivate** is available to full admins only (server action uses `requireAdmin()`, and the database trigger refuses
  non-admin changes). Moderators see no button.
- It asks for confirmation. If the cup is still open, closed-for-registration or active, the confirmation adds a warning
  (with the paid-entry count) and points to "Cancel tournament" for stopping a live cup. It is not blocked, because a
  reversible hide loses nothing.
- **Reactivate** needs no confirmation (it only makes the cup visible again).
- **Delete** is admin only and allowed only when the cup has **no registrations of any status and no matches**, in any
  status. The server re-counts both before deleting, and refuses if the count fails. This keeps the existing rule's
  intent (the cascade never removes payments or results) while also covering an unused open cup, not just drafts. A cup
  with entries shows only Deactivate.
- Money paths (`wallet_apply`, refunds, Paystack) are not touched.

## Where it lives

`/admin/tournaments` list rows (`components/admin/TournamentListRow.tsx`). The two buttons are small client components
(`HideTournamentButton`, `DeleteTournamentButton`) calling `setTournamentHidden` and `deleteTournament` in
`lib/tournaments/admin-actions.ts`, so they can be lifted into the command centre later unchanged.

## Out of scope

Bulk actions, an audit log entry for the change, and a "Deactivated" filter on the admin list (deactivated cups already
appear in "All").
