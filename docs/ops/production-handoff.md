# Spec 0: production steps, in order

Apply the SQL in the production SQL editor. **Apply every migration before deploying the new code:** it reads `tournaments.is_test`, and public lists come up empty without the column.

1. `supabase/migrations/20261228100000_lock_expire_unconfirmed_signups.sql` (independent; apply first, before the branch is pushed)
2. `supabase/migrations/20261228090000_measure_and_tidy.sql`
3. Mark the dry run as a test cup (after step 2):

   ```sql
   update public.tournaments set is_test = true
   where id = (select id from public.tournaments where title ilike '%dry run%')
   returning title, status, is_test;
   ```

   It must return exactly one row with the expected title. If two titles match, it errors and changes nothing. This hides the cup; it does not undo any results, stats or coins the dry run recorded on players.
4. `supabase/migrations/20261228110000_cap_analytics_events.sql`
5. `supabase/migrations/20261228120000_register_cron_heartbeats.sql`
6. `supabase/migrations/20261228130000_is_test_admin_only.sql`
7. Deploy, then run [post-deploy-checks.md](post-deploy-checks.md).

Rollbacks are in `supabase/rollbacks/`. Roll the app back first, then run them newest first.

## Still open

- The privacy page wording about the visit cookie and event log (`sx_aid`) is **pending legal review**. It ships with the code, so the cookie is never live without it.
- **Blocks deploy:** the privacy page shows `[HOSTING PROVIDER]` until it is replaced with the cPanel host's name. `git grep -n 'HOSTING PROVIDER' messages` must print nothing before you deploy.
- After deploying, set up the uptime monitor and record the backup settings: [uptime-and-backups.md](uptime-and-backups.md).
