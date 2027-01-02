# Free daily database backups

Production is on Supabase's free plan, which has no automatic backups. This sets up a free daily copy that is **encrypted with a key only Rex holds** and stored **away from Supabase**.

## How it works

1. A scheduled GitHub Actions job (`.github/workflows/db-backup.yml`, 02:17 UTC daily) runs `scripts/backup/db-backup.sh`.
2. It dumps the database with `pg_dump` 17 (schemas `public`, `auth`, `storage` metadata, `supabase_migrations`), checks the dump is readable, and encrypts it with [age](https://github.com/FiloSottile/age) to a **public** key. The job and the storage bucket can never open it; only the private key can.
3. The encrypted file goes to a Backblaze B2 bucket. It keeps 14 daily copies and 6 monthly ones (the copy of the 1st).
4. On success it pings a dead-man switch (healthchecks.io). If no ping arrives, you get an email. This also catches GitHub silently disabling the schedule.

While the repository is **public**, Actions minutes are free and unlimited and logs are world-readable. If it is made **private** (recommended), see "If the repository is private" below; the job still fits the free allowance. The script never prints the connection string; secrets are masked; the workflow has `contents: read` only and does not run on pull requests, so forks cannot reach the secrets.

## Why these choices (limits checked 2027-01-02, confirm before relying on them)

| Choice | Free? | Why / catch |
|---|---|---|
| GitHub Actions, public repo | Yes, unlimited minutes | Runners are IPv4 only: use Supabase's **session pooler** string, not the direct one. Scheduled runs can be late by several minutes. |
| Backblaze B2 | 10 GB free, no card to start ([source](https://hackceleration.com/labs/free/object-storage)) | Set a daily spending cap at 0 so it can never bill. Cloudflare R2 also has 10 GB free but needs a card on file. |
| age public-key encryption | Yes | A stolen GitHub or B2 login gets only ciphertext. |
| healthchecks.io | Free plan (**to confirm** current limits) | Emails if a daily ping is missing. |
| cPanel cron | Rejected | Shared hosting is unlikely to have `pg_dump` 17 (**unchecked**), and a backup beside the site fails together with it. |
| Task on Rex's computer | Fallback only | Only runs when the computer is on. |

## If the repository is private

GitHub Free includes **$12 of Actions compute a month** for private repositories, about 2,000 minutes on a standard Linux runner at $0.006/minute ([billing docs](https://docs.github.com/en/billing/managing-billing-for-your-products/managing-billing-for-github-actions/about-billing-for-github-actions)). Without a payment method on file, jobs are **blocked** at the limit rather than billed. Estimate from recent runs (PR checks and cPanel builds each take about 3 to 4 minutes): the backup ~3 min x 30 = ~90, PR checks ~4 min x ~40 pushes = ~160, cPanel builds ~4 x ~10 = ~40. Total about 300 of 2,000. If the quota ever runs out the backup is blocked too, and the healthchecks.io email tells you. Check **Settings -> Billing -> Usage** after the first month.

Nothing else in the repo relies on it being public. The cPanel build's one-day artifact retention is about keeping generated keys out of public view; private makes that safer, not different. Logs and secrets handling stay as described.

## Setup (Rex, one step at a time)

1. **Make the key pair** on your own Windows computer, in PowerShell:
   ```powershell
   winget install --id FiloSottile.age -e
   ```
   Close PowerShell and open it again, then:
   ```powershell
   age-keygen -o $HOME\sx-backup-key.txt
   Select-String "public key" $HOME\sx-backup-key.txt
   ```
   The second command shows the line `# public key: age1...`. Copy the `age1...` part: that is the public key and is safe to share. The file `sx-backup-key.txt` is the **private key**. Copy it into a password manager **and** onto a USB stick kept elsewhere. **Losing it means the backups can never be opened.** Never upload or paste it anywhere. (If winget is missing, download the Windows zip from <https://github.com/FiloSottile/age/releases>.)
2. **Backup login** (needs Rex's yes, it changes database access; approved on the card). In the production SQL editor, with a long password you choose:
   ```sql
   create role backup_reader login bypassrls password '<new password>' in role pg_read_all_data;
   alter role backup_reader set default_transaction_read_only = on;
   ```
   **Plain truth about what it can see:** `pg_read_all_data` alone is **not enough**. Tested on a local database: `pg_dump` fails on any table with row-level security ("query would be affected by row-level security policy"), and Supabase uses it on most tables. So the login needs `BYPASSRLS`, which means it **reads every row of every table** in the dump, including emails, phone numbers and payment records. That is what a full backup is. It still **cannot write**: tested, `delete` is refused with "permission denied", and the second line makes its sessions read-only by default. Its password lives only in the GitHub secret. If Supabase refuses `bypassrls` in the first line, stop and tell me; do not fall back to the main login.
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
