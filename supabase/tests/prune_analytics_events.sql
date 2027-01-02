-- Run as one statement. Success is the error ALL_PASSED_ROLLBACK, which also
-- undoes every change, including the delete below.
DO $$
BEGIN
  DELETE FROM public.analytics_events;
  INSERT INTO public.analytics_events (name, anon_id, created_at)
  SELECT 'card_link_visit', 'zzqa-prune-' || n, now() - make_interval(mins => n) FROM generate_series(1, 5) n;
  INSERT INTO public.analytics_events (name, anon_id, created_at)
  VALUES ('card_link_visit', 'zzqa-prune-old', now() - interval '14 months');

  -- Only the age rule deletes. The row cap is enforced by POST /api/events.
  PERFORM public.prune_analytics_events();
  IF (SELECT count(*) FROM public.analytics_events) <> 5 THEN RAISE EXCEPTION 'age rule: expected 5 rows'; END IF;

  IF to_regprocedure('public.prune_analytics_events(integer)') IS NOT NULL THEN
    RAISE EXCEPTION 'the row-cap prune still exists';
  END IF;
  IF has_function_privilege('anon', 'public.prune_analytics_events()', 'execute')
     OR has_function_privilege('authenticated', 'public.prune_analytics_events()', 'execute') THEN
    RAISE EXCEPTION 'players can prune events';
  END IF;
  IF (SELECT command FROM cron.job WHERE jobname = 'prune-analytics-events') NOT LIKE '%prune_analytics_events()%' THEN
    RAISE EXCEPTION 'the daily job does not call the function';
  END IF;

  RAISE EXCEPTION 'ALL_PASSED_ROLLBACK';
END $$;
