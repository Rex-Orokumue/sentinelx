# Uptime monitoring and backups

Anything marked **to confirm** cannot be checked from this repo. Write the answer in this file when you have it.

## Uptime monitor

Set this up **after** the deploy and `20261228120000_register_cron_heartbeats.sql`. Before both, `/api/health` does not exist or answers `degraded`.

First check the endpoint yourself. It should print `{"status":"ok"}` and `200`:

```bash
curl -s -w '\n%{http_code}\n' https://sentinelxesports.com.ng/api/health
```

Then pick a free monitor. UptimeRobot is one option: at the time of writing its free plan was reported to allow commercial use, with 5-minute checks. **To confirm** on its pricing and terms pages, along with push alerts in its mobile app on the free plan. Any service with a free HTTP monitor and phone push works.

1. Create the account with an email address you read, and turn on two-factor sign-in.
2. Install the service's phone app, sign in, and allow notifications.
3. Add an HTTP(S) monitor for `https://sentinelxesports.com.ng/api/health`, at the shortest free interval. It should treat anything other than a 2xx answer as down (`503` means the database check failed).
4. Set its alert contact to the phone app's push notification, plus email as a backup.
5. **Prove the alert arrives.** Add a second monitor for `https://sentinelxesports.com.ng/api/zz-alert-test` (it does not exist, so it reads as down), wait for the push, then delete that monitor.
6. Make sure the phone does not silence or battery-restrict the app.

### Optional: watch the scheduled jobs

`/api/health/cron` answers `503` when a job is overdue or the events table is full; `warnings` in the body says which, so read it rather than the status code alone. It needs the header `Authorization: Bearer <CRON_SECRET>`, so the monitor must support custom headers (**to confirm**: often a paid feature).

This hands your cron secret to a third party, and that secret can trigger every cron route. If you are not comfortable with that, check by hand once a week instead:

```bash
curl -s -H "Authorization: Bearer $CRON_SECRET" https://sentinelxesports.com.ng/api/health/cron
```

## Backups

The free automatic daily backup is set up in [database-backups.md](database-backups.md). The manual steps below remain as a fallback.

Supabase's [backup guide](https://supabase.com/docs/guides/platform/backups) says Pro, Team and Enterprise projects are backed up daily (Pro keeps 7 days), recommends that free projects export their own, and states that **database backups do not include Storage files**. Check what **your** projects actually have.

### Check in the dashboard

Do this for production (`itxubrkbropttfdackmi`) and staging (`ofxmoxpvwbemfouaowoa`). Look at **Organization → Billing** for the plan and **Database → Backups** for the rest.

| Question | Production | Staging |
|---|---|---|
| Plan | **to confirm** | **to confirm** |
| Are scheduled backups listed at all? | **to confirm** | **to confirm** |
| Type (logical, physical, or point-in-time) | **to confirm** | **to confirm** |
| Frequency | **to confirm** | **to confirm** |
| Retention (how far back the oldest one goes) | **to confirm** | **to confirm** |
| Date of the newest backup | **to confirm** | **to confirm** |
| Can a backup be downloaded? | **to confirm** | **to confirm** |

Also record who can restore, and where a copy of Storage files (screenshots, recordings, photos) would come from: **to confirm**.

If production has no scheduled backups, treat that as urgent. Until it does, take the dump below from production on a fixed day each week and keep it somewhere private and off this computer.

## Restore test (from staging)

This copies staging into a throwaway database on your computer and compares the two. It changes nothing on staging. You need Docker Desktop running, the Supabase CLI, and staging's database password (dashboard → **Connect** → session pooler string).

**These steps have not been run yet.** Note what fails and fix this file.

Work in a new folder **outside the repo**, because the dump holds personal data.

```bash
mkdir ~/restore-test && cd ~/restore-test
# Percent-encode any special characters in the password (@ is %40, # is %23).
export STAGING='<staging session pooler connection string>'

# 1. Dump
supabase db dump --db-url "$STAGING" -f roles.sql --role-only
supabase db dump --db-url "$STAGING" -f schema.sql
supabase db dump --db-url "$STAGING" -f data.sql --use-copy --data-only

# 2. Start an empty local Supabase. First set db.major_version in supabase/config.toml
#    to staging's Postgres version (dashboard -> Settings -> Infrastructure).
supabase init
supabase start

# 3. Restore into it
{ cat roles.sql schema.sql; echo 'SET session_replication_role = replica;'; cat data.sql; } |
  docker exec -i supabase_db_restore-test psql -U postgres --single-transaction -v ON_ERROR_STOP=1
```

**4. Compare.** Run this in staging's SQL editor, and again locally with `docker exec -i supabase_db_restore-test psql -U postgres -c "<the query>"`:

```sql
select (select count(*) from auth.users) as users, (select count(*) from public.profiles) as profiles,
       (select count(*) from public.tournaments) as cups, (select count(*) from public.matches) as matches,
       (select count(*) from public.withdrawal_requests) as withdrawals;
```

- **Pass:** the restore ends without an error and all five numbers match.
- Scheduled jobs are not part of this dump. Recreate them from [cron-jobs.md](cron-jobs.md).

**5. Clean up:** `supabase stop --no-backup`, then delete `~/restore-test`.

This proves you can rebuild from your own dump. It does **not** prove Supabase's scheduled backups restore. To test those, use "Restore to a new project" if your plan offers it (**to confirm**, and it can cost money). Do not use an in-place restore as a test: it overwrites the project and takes it offline.

| Date of last restore test | Result |
|---|---|
| never | — |
