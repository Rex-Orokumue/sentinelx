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

## Before marking the dry run as a test cup

Look at what it touched. Hiding the cup does not undo SX Score, wins or coins already recorded.

```sql
select t.title,
  (select count(*) from public.tournament_registrations r where r.tournament_id = t.id) as entrants,
  (select count(*) from public.matches m where m.tournament_id = t.id) as matches,
  (select count(*) from public.sx_score_events e join public.matches m on m.id = e.match_id where m.tournament_id = t.id) as score_events,
  (select count(distinct e.player_id) from public.sx_score_events e join public.matches m on m.id = e.match_id where m.tournament_id = t.id) as players_scored
from public.tournaments t where t.title ilike '%dry run%';
```

## Compare with the planning numbers

After the migrations, run this read-only query. The planning numbers were 204 sign-ups, 118 entered, 43 repeat, 15 with 4 or more and 86 never entered. New activity since then, and test cups, account for differences; anything else needs explaining. (`entered` counts paid or waived entries.)

```sql
select
  (select count(*) from public.analytics_auth_users()) as registered,
  (select count(email_confirmed_at) from public.analytics_auth_users()) as confirmed,
  (select sum(players) from public.v_repeat_play where cups_entered >= 1) as entered,
  (select sum(players) from public.v_repeat_play where cups_entered >= 2) as repeat_players,
  (select sum(players) from public.v_repeat_play where cups_entered >= 4) as four_plus,
  (select sum(players) from public.v_repeat_play where cups_entered = 0) as never_entered;
```

## Still open

- The privacy page wording about the visit cookie and event log (`sx_aid`) is **pending legal review**. It ships with the code, so the cookie is never live without it.
- After deploying, set up the uptime monitor and record the backup settings: [uptime-and-backups.md](uptime-and-backups.md).
