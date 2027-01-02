-- The daily prune limited analytics_events by age only, so a flood could still
-- grow it without bound. It now also keeps at most max_rows, oldest out first.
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

-- Scheduling an existing job name replaces that job.
SELECT cron.schedule(
  'prune-analytics-events',
  '20 3 * * *',
  $$ SELECT public.prune_analytics_events() $$
);
