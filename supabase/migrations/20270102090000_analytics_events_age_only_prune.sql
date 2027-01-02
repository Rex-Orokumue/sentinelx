-- The daily prune also deleted the oldest rows beyond 500,000, so a flood could
-- push real history out. The cap now lives in POST /api/events, which stops
-- recording instead. Only the 13-month age rule deletes.
--
-- Do not run 20261228110000 again after this one: it would add a second
-- prune_analytics_events and make the daily job's call ambiguous.
BEGIN;

DROP FUNCTION IF EXISTS public.prune_analytics_events(integer);

CREATE OR REPLACE FUNCTION public.prune_analytics_events()
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$
  DELETE FROM public.analytics_events WHERE created_at < now() - interval '13 months';
$$;

REVOKE EXECUTE ON FUNCTION public.prune_analytics_events() FROM PUBLIC, anon, authenticated;

-- Scheduling an existing job name replaces that job.
SELECT cron.schedule(
  'prune-analytics-events',
  '20 3 * * *',
  $$ SELECT public.prune_analytics_events() $$
);

COMMIT;
