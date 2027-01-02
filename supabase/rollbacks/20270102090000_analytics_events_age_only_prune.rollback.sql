-- Undoes supabase/migrations/20270102090000_analytics_events_age_only_prune.sql:
-- back to the prune that also trims to 500,000 rows. Run before the older
-- Spec 0 rollbacks.
BEGIN;

DROP FUNCTION IF EXISTS public.prune_analytics_events();

CREATE OR REPLACE FUNCTION public.prune_analytics_events(max_rows integer DEFAULT 500000)
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$
  DELETE FROM public.analytics_events WHERE created_at < now() - interval '13 months';
  DELETE FROM public.analytics_events WHERE id IN (
    SELECT id FROM public.analytics_events ORDER BY created_at DESC, id DESC OFFSET max_rows
  );
$$;

REVOKE EXECUTE ON FUNCTION public.prune_analytics_events(integer) FROM PUBLIC, anon, authenticated;

SELECT cron.schedule(
  'prune-analytics-events',
  '20 3 * * *',
  $$ SELECT public.prune_analytics_events() $$
);

COMMIT;
