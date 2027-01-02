# Specs 1a and 1b: production release

Fixture scheduling (1a), then deadlines, walkovers and confirm-to-play (1b). Nothing here is in production yet.

## Before you start

- [ ] Spec 0 is already live ([production-handoff.md](production-handoff.md), steps 1 to 8, including `20270102090000_analytics_events_age_only_prune.sql`). The migrations below read its views and `cron_heartbeats`.
- [ ] A production database backup has been taken and confirmed.

## Migrations, in this order

Apply each file whole, in the production SQL editor, **before** running the "Build for cPanel" workflow. The new code reads the new columns.

| # | Migration | Adds | Rollback (in `supabase/rollbacks/`) |
|---|---|---|---|
| 1 | `20270102072000_fixture_scheduling.sql` | agreed times, opponent reports, `tournaments.use_agreed_time` | `20270102072000_fixture_scheduling.rollback.sql` |
| 2 | `20270102100000_fixture_agreement_measures.sql` | view for the growth page | `20270102100000_fixture_agreement_measures.rollback.sql` |
| 3 | `20270102110000_deadlines_confirm_to_play.sql` | play-by deadlines, no-show reports, confirmation, waitlist offers, the recorded entry fee, the `confirm-to-play` heartbeat row | `20270102110000_deadlines_confirm_to_play.rollback.sql` |
| 4 | `20270102120000_cup_running_measures.sql` | `matches.walkover_outcome`, view for the growth page | `20270102120000_cup_running_measures.rollback.sql` |

Each migration can be applied once only. SQL run in the editor is not recorded in Supabase's migration history, so do not `supabase db push` on production without marking them as applied.

Staging received migration 3 in several pieces while it was being written (`deadlines_confirm_to_play`, `deadlines_set_play_by`, `accept_offer_counts_as_confirmation`, `deadlines_review_fixes` and one heartbeat insert). The file is the complete version.

## Deploy

1. Apply the four migrations.
2. Run the build workflow and deploy.
3. **Schedule the new cron straight away.** `confirm-to-play`, `15 * * * *` (UTC), a POST to `<site>/api/cron/confirm-to-play` with the `CRON_SECRET` bearer, set up like the other jobs (`pg_cron` + `pg_net`). Until it has run, `/api/health/cron` reports it; after two hours it turns `degraded`.
4. Check the list below.

## Rolling back

Roll the app back first, then run the rollback files **newest first** (4, 3, 2, 1). Unschedule `confirm-to-play`. Refunds already made by a release stay made: no rollback touches the wallet ledger. Before rolling back, deal with released entries (`release_reason` is not null): the old app lets them pay again for a place that stays removed.

**The rollback files have not been run anywhere.** Try them on staging before relying on them. Rolling back deletes no-show reports, time suggestions and opponent reports.

## What is on after deploy

| Behaviour | On by default? |
|---|---|
| Agreeing a time in the Match Room, reminders, report/block | Yes |
| Play-by deadline on new fixtures | Yes, for cups with automatic round dates (`round_start_date` set) |
| 24h and 6h deadline warnings (in app and push, no WhatsApp) | Yes, where there is a deadline |
| Walkover proposals (staff still confirm each one) | Yes |
| Check-in around the agreed time | **No**: per-cup switch, leave off until the mobile app supports agreed times |
| Players must confirm before the draw | **No** for existing cups. **The admin form ticks it by default for new paid cups**: untick it until you want it. Not available on invitation cups |
| Registration capacity | **Now enforced.** Before, a new player saw a full cup as open to the register action; check `max_players` on open cups before deploying |
| Waitlist on a full open cup | Yes, free solo cups only |

## Check after deploy

- [ ] `/api/health/cron` is `ok` after the first `confirm-to-play` run.
- [ ] `/admin/growth` loads and shows "Match times" and "How cups ran".
- [ ] Open a scheduled match as one of its players: the time card, and the play-by line if the cup has round dates.
- [ ] Open the same match signed out: none of those controls show.
- [ ] `select count(*) from matches where status in ('scheduled','live') and play_by is not null;` counts only fixtures created after migration 3. Existing fixtures have no deadline and behave as before (end of their match day).
- [ ] First weekly cup: after its first deadline, `/admin/results` shows proposals. Check the evidence before confirming the first few.

## First confirm-to-play run

Turn it on for **one** paid cup with a start date. **Closing registration draws the cup**, and nothing is released after the draw, so keep registration open until the release hour (24 hours before the start) has passed, then close. Watch that hour, then run:

```sql
select p.username, r.status, r.payment_status, r.release_reason, w.amount, w.note
from tournament_registrations r
join profiles p on p.id = r.player_id
left join wallet_transactions w on w.reference_id = r.id and w.note = 'confirm_release:' || r.id
where r.tournament_id = '<cup id>' and r.release_reason is not null;
```

Every paid, released entry should show exactly one credit equal to what was paid (the fee less any coin discount). Coins used come back separately. An entry with no record of the amount is **not** released; it stays "waiting" on the cup's registrations page for you to settle by hand. That includes **every Paystack entry paid before migration 3**, so turn confirmation on only for cups whose registration opens after it.

## Not built

- **Waitlist while open for paid cups.** The payment flow cannot turn a waitlisted entry into a paid one without new money handling. Paid cups keep manual add and substitute.
- Mobile app screens for agreed times, no-show reports, confirmation and offers.
