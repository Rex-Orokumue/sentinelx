-- Removes only registrations that never ran.
DELETE FROM public.cron_heartbeats
WHERE last_status = 'pending'
  AND job IN (SELECT column1 FROM (VALUES ('cascade-season-invitations'), ('execute-account-deletions'), ('fixture-reminders'),
  ('refund-abandoned-coin-discounts'), ('resolve-noshow-matches'), ('snapshot-ranks')) AS registered);
