-- Registers each job that has an app route, so one that never runs is noticed:
-- updated_at marks when its grace period (two intervals) started.
INSERT INTO public.cron_heartbeats (job, last_status)
VALUES ('cascade-season-invitations', 'pending'), ('execute-account-deletions', 'pending'), ('fixture-reminders', 'pending'),
  ('refund-abandoned-coin-discounts', 'pending'), ('resolve-noshow-matches', 'pending'), ('snapshot-ranks', 'pending')
ON CONFLICT (job) DO NOTHING;
