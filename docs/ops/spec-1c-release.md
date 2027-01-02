# Spec 1c release: admin speed and promo kit

Branch `feat/spec-1c`. Built and tested against staging (`ofxmoxpvwbemfouaowoa`) only. Nothing here has touched production.

## Before you start

- [ ] Spec 0's production steps are done ([production-handoff.md](production-handoff.md)). This code sits on top of Spec 0 and reads `tournaments.is_test`.
- [ ] A production database backup is taken and confirmed.
- [ ] Someone who speaks Pidgin has read the announcement text (`lib/tournaments/announcement-text.ts`) and `notifications.push.payoutLate` in `messages/pcm.json`.
- [ ] Read-only check in the production SQL editor. Expect one row whose definition lists the allowed sources inside `ARRAY[...]`. Keep a copy.

  ```sql
  select pg_get_constraintdef(oid) from pg_constraint
   where conrelid = 'public.sx_coin_transactions'::regclass and conname = 'sx_coin_transactions_source_check';
  ```

## Migrations for production, in order

Spec 1c adds **one** migration. Apply it **before** running the "Build for cPanel" workflow: the new code reads the new columns.

| # | Migration | Rollback |
|---|---|---|
| 1 | `supabase/migrations/20270102100000_admin_speed_and_promo_kit.sql` | `supabase/rollbacks/20270102100000_admin_speed_and_promo_kit.rollback.sql` |

Run the whole file as one batch inside `BEGIN; ... COMMIT;`. It cannot be run twice. SQL run in the editor is not recorded in Supabase's migration history.

It adds `tournaments.sponsor_name` and `sponsor_amount`, the tables `tournament_templates`, `tournament_promo_steps` and `platform_settings` (staff read, service role writes), the coin source `payout_make_good` with a one-per-withdrawal index, and a `payout-watch` heartbeat row.

**Rollback:** deploy the previous app first, then run the rollback file. It **destroys** templates, checklist ticks, settings and sponsor amounts. Coins already credited stay, and so does the `payout_make_good` value in the constraint.

## Tell staff before the deploy

Cup dates typed into the form are now read as Nigerian time (WAT). Before this release they were saved as UTC and shown one hour late. Anyone who has been typing times an hour early to make up for that must stop. Dates already saved do not move.

## Deploy and set up

1. Apply the migration.
2. Run "Build for cPanel" and deploy.
3. **Within an hour of step 1**, schedule the payout watcher, or `/api/health/cron` reports it overdue. In the production SQL editor, replace `<CRON_SECRET>` (never paste the filled-in line anywhere else):

   ```sql
   select cron.schedule('payout-watch', '*/30 * * * *', $$
     select net.http_post(
       url := 'https://sentinelxesports.com.ng/api/cron/payout-watch',
       headers := jsonb_build_object('Authorization', 'Bearer <CRON_SECRET>'),
       timeout_milliseconds := 30000
     );
   $$);
   ```

   To undo: `select cron.unschedule('payout-watch');`
4. Set the backup payer at `/admin/settings`.
5. Create the four seed templates ([seed-templates.md](seed-templates.md)).
6. Publish the next cup through the new flow and work its checklist for one full cycle before judging it.

## Check after deploy

- [ ] `/admin/today` loads, as an admin and as a moderator. A moderator sees no withdrawal items and no Finance or Settings links.
- [ ] A moderator opening `/admin/finance`, a cup's `/finance` page or `/admin/settings` is turned away.
- [ ] A cup's edit page: the times shown match what players see. Save it once and confirm they do not move.
- [ ] Open registration on a cup: its Promote page shows 8 checklist steps (fewer if some of its dates are empty), both announcement texts and a poster that downloads.
- [ ] Open the WhatsApp share link on a phone: the text and link arrive intact.
- [ ] `/admin/finance` numbers for one finished cup match its registrations.
- [ ] `/admin/growth` loads and shows the Promotion section.
- [ ] After 30 minutes, `/api/health/cron` shows `payout-watch` as `ok`.
- [ ] After the first withdrawal paid more than 24 hours late: one 200-coin entry and one notification for that player.
- [ ] `/admin/today`, Promote and Finance on a 375px-wide phone. This was not checked before release.

## Known gaps to decide on (found during the build, not changed)

- `resolveWalletWithdrawal` updates the request without checking it is still pending, so two simultaneous rejections could refund twice. This predates Spec 1c.
- The help page and the Terms say withdrawals take "1–5 business days"; `BalanceHeroCard` and `WithdrawalStatusPanel` say "within 24 hours". Neither matches the new wording exactly.
- `sponsor_name` and `sponsor_amount` are publicly readable, like the rest of the `tournaments` row.
- Moderators can read `platform_settings` directly. It holds the backup payer's id and one row per payout alert (withdrawal id and time sent, no amounts or names). The spec says "staff-read" in one place and "admin-only" in another; say if it should be admin-only.
- If the database fails at the moment a late withdrawal is marked paid, the make-good is logged as failed and not retried.
- The generated database types include tables from the inter-group league work already on staging, which this branch has no migration for.
