-- Undoes supabase/migrations/20261228110000_cap_analytics_events.sql: back to
-- the age-only prune. Run before the measure_and_tidy rollback, not after.
BEGIN;

SELECT cron.schedule(
  'prune-analytics-events',
  '20 3 * * *',
  $$ DELETE FROM public.analytics_events WHERE created_at < now() - interval '13 months' $$
);
DROP FUNCTION IF EXISTS public.prune_analytics_events(integer);

COMMIT;
