# Release: Specs 1a, 1b and 1c in one upload

Fixture scheduling (1a), deadlines, walkovers and confirm-to-play (1b), admin speed and promo kit (1c). This replaces the separate `specs-1ab-release.md` and `spec-1c-release.md`. Built and tested against staging (`ofxmoxpvwbemfouaowoa`) only. Nothing here has touched production (`itxubrkbropttfdackmi`).

Main already holds Spec 0, the league, the refund fix (PR 20), the credit form fix (PR 21), the growth page (PRs 17 and 23) and deactivate/delete for cups (PR 24).

## Before you start

- [ ] A fresh manual database copy, taken today, listed and stored (the Supabase plan has no backups). Steps: the database copy steps in the project chat.
- [ ] **Check `max_players` on every open cup.** Registration now really stops at a full cup; before, a new player saw a full cup as open to the register action. Raise the limit on any cup that should still take players.
- [ ] Know that **entries paid through Paystack before migration 3 cannot be refunded automatically** (no fee was recorded at payment). Confirm-to-play leaves them "waiting" for you to settle by hand, so turn it on only for cups whose registration opens after the migration.
- [ ] `20270102180000_user_totals_view.sql` is already on production (it was applied 2027-01-02). The six files below sort after it.
- [ ] Someone who speaks Pidgin has read the announcement text (`lib/tournaments/announcement-text.ts`) and `notifications.push.payoutLate` in `messages/pcm.json`. Not blocking; it can be fixed after release.
- [ ] Read-only check in the production SQL editor. Expect one row whose definition lists the allowed sources inside `ARRAY[...]`. Keep a copy.

  ```sql
  select pg_get_constraintdef(oid) from pg_constraint
   where conrelid = 'public.sx_coin_transactions'::regclass and conname = 'sx_coin_transactions_source_check';
  ```

## Tell staff before the deploy

Cup dates typed into the form are now read as Nigerian time (WAT). Before this release they were saved as UTC and shown one hour late. Anyone who has been typing times an hour early must stop. Dates already saved do not move.

## Migrations for production, in this order

Apply each file whole in the production SQL editor, one at a time, **before** running "Build for cPanel". The new code reads the new columns. Each file can be applied once only. SQL run in the editor is not recorded in Supabase's migration history, so do not `supabase db push` on production without marking them as applied.

| # | Migration (`supabase/migrations/`) | Adds | Rollback (`supabase/rollbacks/`) |
|---|---|---|---|
| 1 | `20270102190000_fixture_scheduling.sql` | agreed times, opponent reports, `tournaments.use_agreed_time` | `20270102190000_fixture_scheduling.rollback.sql` |
| 2 | `20270102190100_fixture_agreement_measures.sql` | view for the growth page | `20270102190100_fixture_agreement_measures.rollback.sql` |
| 3 | `20270102190200_deadlines_confirm_to_play.sql` | play-by deadlines, no-show reports, confirmation, waitlist offers, the recorded entry fee (`tournament_registrations.fee_paid_naira`, set by a trigger when a Paystack entry is paid), the `confirm-to-play` heartbeat row | `20270102190200_deadlines_confirm_to_play.rollback.sql` |
| 4 | `20270102190300_cup_running_measures.sql` | `matches.walkover_outcome`, view for the growth page | `20270102190300_cup_running_measures.rollback.sql` |
| 5 | `20270102190400_admin_speed_and_promo_kit.sql` | `tournaments.sponsor_name`/`sponsor_amount`, `tournament_templates`, `tournament_promo_steps`, `platform_settings`, coin source `payout_make_good`, the `payout-watch` heartbeat row | `20270102190400_admin_speed_and_promo_kit.rollback.sql` |
| 6 | `20270102200000_lock_check_ins_and_admin_flags.sql` | check-ins are written only by the server; only admins can change `requires_confirmation` and `use_agreed_time` (same guard as `is_test`) | `20270102200000_lock_check_ins_and_admin_flags.rollback.sql` |

Migrations 1 to 5 were renamed from the versions on staging and on the feature branches (`20270102072000`, `…100000` twice, `…110000`, `…120000`) so they sort after production's `20270102180000` and no two share a version. The SQL is unchanged. Staging already has all five, recorded under its own timestamps, so staging needs nothing.

Files 1 to 4 came from the 1a/1b branch. Staging received file 3 in several pieces while it was written (`deadlines_confirm_to_play`, `deadlines_set_play_by`, `accept_offer_counts_as_confirmation`, `deadlines_review_fixes` and a heartbeat insert); the file is the complete version. File 5 adds a column check on the coin sources; run it as one batch inside `BEGIN; ... COMMIT;`.

## Deploy

1. Apply the six migrations.
2. Run "Build for cPanel" from the merged `main`, upload, install (the install step from the project chat).
3. **Schedule both new jobs straight away**, or `/api/health/cron` goes `degraded` after two hours. In the production SQL editor, replace `<CRON_SECRET>` (never paste the filled-in lines anywhere else):

   ```sql
   select cron.schedule('confirm-to-play', '15 * * * *', $$
     select net.http_post(
       url := 'https://sentinelxesports.com.ng/api/cron/confirm-to-play',
       headers := jsonb_build_object('Authorization', 'Bearer <CRON_SECRET>'),
       timeout_milliseconds := 30000
     );
   $$);

   select cron.schedule('payout-watch', '*/30 * * * *', $$
     select net.http_post(
       url := 'https://sentinelxesports.com.ng/api/cron/payout-watch',
       headers := jsonb_build_object('Authorization', 'Bearer <CRON_SECRET>'),
       timeout_milliseconds := 30000
     );
   $$);
   ```

   To undo: `select cron.unschedule('confirm-to-play');` and `select cron.unschedule('payout-watch');`
4. Set the backup payer at `/admin/settings`.
5. Create the four seed templates ([seed-templates.md](seed-templates.md)).

## Rolling back

Roll the app back first (the newest `~/sentinelx-backup-*.tar.gz`), then unschedule both jobs, then run the rollback files **newest first** (6, 5, 4, 3, 2, 1). Rollback 5 **destroys** templates, checklist ticks, settings and sponsor amounts. Rollbacks 1 to 4 delete time suggestions, opponent reports and no-show reports. Refunds and coins already paid stay paid: no rollback touches the wallet ledger or the `payout_make_good` value in the constraint. Before rolling back, deal with released entries (`release_reason` is not null): the old app lets them pay again for a place that stays removed. Rollbacks 1 to 5 were run in this order (5 to 1) on staging inside a transaction that was then rolled back: they execute without error and staging is unchanged. They have not been run for real, and they drop data, so rehearse on a copy first.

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
| 24-hour payout timer, alerts and the 200-coin make-good | Yes, once `payout-watch` runs |

Cup templates and "duplicate cup" now carry the two switches above (agreed-time check-in and confirm-to-play). They do not carry the league side names.

## Check after deploy

- [ ] Migration 6: on a match page, check in as a player on the website. It still works. A moderator saving a cup with confirm-to-play unticked still saves.

- [ ] `/api/health/cron` is `ok` once `confirm-to-play` has run (up to an hour) and `payout-watch` has run (30 minutes). Read the body, not only the status.
- [ ] `/admin/growth` loads on a phone and shows "Match times", "How cups ran" and "Promotion", plus the registered-users figure from the last release.
- [ ] `/admin/today` loads as an admin and as a moderator. A moderator sees no withdrawal items and no Finance or Settings links.
- [ ] A moderator opening `/admin/finance`, a cup's `/finance` page or `/admin/settings` is turned away.
- [ ] A cup's edit page: the times shown match what players see. Save it once and confirm they do not move.
- [ ] Open a scheduled match as one of its players: the time card, and the play-by line if the cup has round dates. Open it signed out: none of those controls show.
- [ ] `select count(*) from matches where status in ('scheduled','live') and play_by is not null;` counts only fixtures created after migration 3. Existing fixtures have no deadline and behave as before.
- [ ] Open registration on a cup: its Promote page shows 8 checklist steps (fewer if some dates are empty), both announcement texts and a poster that downloads. Open the WhatsApp share link on a phone: text and link arrive intact.
- [ ] `/admin/finance` numbers for one finished cup match its registrations.
- [ ] Withdrawal queue: mark one test request paid, then try again in a second tab. The second must say it is already resolved. (The refund fix is live from the last release.)
- [ ] After the first withdrawal paid more than 24 hours late: one 200-coin entry and one notification for that player.
- [ ] `/admin/today`, Promote, Finance and the new match screens on a 375px-wide phone. Not checked before release.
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

## Known gaps, decided by default (easy to change later)

- **Moderators can read `platform_settings`.** It holds the backup payer's id and one row per payout alert (withdrawal id and time, no amounts or names). Left as built ("staff read").
- **Payout wording.** The help page and Terms say withdrawals take "1–5 business days"; `BalanceHeroCard` and `WithdrawalStatusPanel` say "within 24 hours". Left as it is; the 24-hour timer only pays a make-good when a request passes 24 hours.
- **Admin-only switches.** `is_test`, `requires_confirmation` and `use_agreed_time` are enforced in the database (migration 6). Moderators can still edit everything else on a cup. Rollback 6 puts back the older `is_test`-only guard and the old check-in insert rule.
- A read error in the walkover sweep now stops the run instead of counting as "nobody checked in"; a proposal is only written while the match is still scheduled or live; one failed release no longer stops the others (the run still reports failure at the end).
- Deferred, not fixed: no notice to a player when staff release them; squad cups ignore the confirmation box; referral rewards survive refunds; entrants can read staff confirmation notes; a deadline set before a match has a date is lost; the results queue omits the reported player's reply; long names push the match header off-screen on 375px.
- `sponsor_name` and `sponsor_amount` are publicly readable, like the rest of the `tournaments` row.
- If the database fails at the moment a late withdrawal is marked paid, the make-good is logged as failed and not retried.
- `lib/supabase/types.ts` was rebuilt by combining the two branches' generated files and checked against a staging export (same tables, views and columns). Regenerate it from staging with the CLI to confirm there is no difference.

## Not built

- **Waitlist while open for paid cups.** The payment flow cannot turn a waitlisted entry into a paid one without new money handling. Paid cups keep manual add and substitute.
- Mobile app screens for agreed times, no-show reports, confirmation and offers.
