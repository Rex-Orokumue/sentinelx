# Free daily database backups

Production is on Supabase's free plan, which has no automatic backups. This sets up a free daily copy that is **encrypted with a key only Rex holds** and stored **away from Supabase**.

## How it works

1. A scheduled GitHub Actions job (`.github/workflows/db-backup.yml`, 02:17 UTC daily) runs `scripts/backup/db-backup.sh`.
2. It dumps the database with `pg_dump` 17 (schemas `public`, `auth`, `storage` metadata, `supabase_migrations`), checks the dump is readable, and encrypts it with [age](https://github.com/FiloSottile/age) to a **public** key. The job and the storage bucket can never open it; only the private key can.
3. The encrypted file goes to a Backblaze B2 bucket. It keeps 14 daily copies and 6 monthly ones (the copy of the 1st).
4. On success it pings a dead-man switch (healthchecks.io). If no ping arrives, you get an email. This also catches GitHub silently disabling the schedule.

The repository is **public**, so Actions minutes are free and unlimited, and logs are world-readable. The script never prints the connection string; secrets are masked; the workflow has `contents: read` only and does not run on pull requests, so forks cannot reach the secrets.

## Why these choices (limits checked 2027-01-02, confirm before relying on them)

| Choice | Free? | Why / catch |
|---|---|---|
| GitHub Actions, public repo | Yes, unlimited minutes | Runners are IPv4 only: use Supabase's **session pooler** string, not the direct one. Scheduled runs can be late by several minutes. |
| Backblaze B2 | 10 GB free, no card to start ([source](https://hackceleration.com/labs/free/object-storage)) | Set a daily spending cap at 0 so it can never bill. Cloudflare R2 also has 10 GB free but needs a card on file. |
| age public-key encryption | Yes | A stolen GitHub or B2 login gets only ciphertext. |
| healthchecks.io | Free plan (**to confirm** current limits) | Emails if a daily ping is missing. |
| cPanel cron | Rejected | Shared hosting is unlikely to have `pg_dump` 17 (**unchecked**), and a backup beside the site fails together with it. |
| Task on Rex's computer | Fallback only | Only runs when the computer is on. |

## Setup (Rex, one step at a time)

1. **Make the key pair** on your computer (not on a shared one): `age-keygen -o sx-backup-key.txt`. It prints `Public key: age1...`. Keep `sx-backup-key.txt` in a password manager **and** an offline copy (USB stick). **Losing it means the backups cannot be opened.** Never upload it anywhere.
2. **Read-only database login** (needs Rex's yes, it changes database access). In the production SQL editor, with a password you choose:
   ```sql
   create role backup_reader login password '<new password>' in role pg_read_all_data;
   ```
   The connection user is then `backup_reader.<project-ref>` on the session pooler, port 5432.
3. **Backblaze B2:** create an account, a **private** bucket, and an application key limited to that bucket. Note the bucket name, the S3 endpoint (for example `https://s3.us-west-004.backblazeb2.com`), the key ID and the key. Set a daily cap of 0 in Caps & Alerts.
4. **healthchecks.io:** create a check with period 1 day, grace 3 hours, email alert. Copy its ping URL.
5. **GitHub → Settings → Secrets and variables → Actions.** Secrets: `BACKUP_DB_URL` (session pooler string for `backup_reader`), `B2_KEY_ID`, `B2_APP_KEY`, `BACKUP_HEALTHCHECK_URL`. Variables: `BACKUP_AGE_RECIPIENT` (the `age1...` public key), `B2_BUCKET`, `B2_ENDPOINT`.
6. **Test:** Actions → Database backup → Run workflow with *dry run* ticked, then once without. Check the file appears under `daily/` in the bucket and that healthchecks shows a ping.

## Restore test (do it once, then every quarter)

Proves a copy really comes back. Work in a new folder **outside the repo**: the files hold personal data.

```bash
mkdir ~/restore-test && cd ~/restore-test
# download daily/sx-prod-YYYY-MM-DD.dump.age from the bucket, then:
age -d -i /path/to/sx-backup-key.txt -o db.dump sx-prod-YYYY-MM-DD.dump.age
pg_restore --list db.dump | head        # readable?
# throwaway database (Docker):
docker run -d --name sxr -e POSTGRES_PASSWORD=x -p 55433:5432 supabase/postgres:17.6.1.084
pg_restore --no-owner -h localhost -p 55433 -U postgres -d postgres db.dump
```

Compare the counts from the query in [uptime-and-backups.md](uptime-and-backups.md) against production. Errors about missing Supabase roles or extensions are normal; row counts matching is the pass mark. Then `docker rm -f sxr` and delete the folder. Record the date here:

| Date of last restore test | Result |
|---|---|
| never | — |

To restore for real: create a new Supabase project, restore into it, then recreate the scheduled jobs from [cron-jobs.md](cron-jobs.md) and re-point the site's environment keys.

## What is NOT covered

- **Storage files** (screenshots, recordings, avatars) are not in a database copy; only their names are. Protecting them means a second job that syncs the bucket contents to B2 (encrypted with the same key). Whether it fits in 10 GB depends on total size: check it first with `select pg_size_pretty(sum((metadata->>'size')::bigint)) from storage.objects;`. Not built yet.
- **Scheduled jobs** (pg_cron) and **Auth settings / email templates** live outside the dump. They are rebuilt from the repo docs.
- B2 keeps no tamper protection: someone with the bucket key could delete copies. The key is limited to one bucket; Object Lock is a later option.
