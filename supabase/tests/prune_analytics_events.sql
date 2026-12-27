-- Run as one statement. Success is the error ALL_PASSED_ROLLBACK, which also
-- undoes every change, including the delete below.
DO $$
DECLARE
  kept text[];
BEGIN
  DELETE FROM public.analytics_events;
  INSERT INTO public.analytics_events (name, anon_id, created_at)
  SELECT 'card_link_visit', 'zzqa-prune-' || n, now() - make_interval(mins => n) FROM generate_series(1, 5) n;
  INSERT INTO public.analytics_events (name, anon_id, created_at)
  VALUES ('card_link_visit', 'zzqa-prune-old', now() - interval '14 months');

  -- Under the cap, only the age rule applies.
  PERFORM public.prune_analytics_events();
  IF (SELECT count(*) FROM public.analytics_events) <> 5 THEN RAISE EXCEPTION 'age rule: expected 5 rows'; END IF;

  -- Over the cap, the oldest go first.
  PERFORM public.prune_analytics_events(3);
  SELECT array_agg(anon_id ORDER BY created_at DESC) INTO kept FROM public.analytics_events;
  IF kept IS DISTINCT FROM ARRAY['zzqa-prune-1', 'zzqa-prune-2', 'zzqa-prune-3'] THEN
    RAISE EXCEPTION 'cap kept %', kept;
  END IF;

  IF pg_get_function_arguments('public.prune_analytics_events(integer)'::regprocedure) NOT LIKE '%DEFAULT 500000' THEN
    RAISE EXCEPTION 'default cap is not 500000';
  END IF;
  IF has_function_privilege('anon', 'public.prune_analytics_events(integer)', 'execute')
     OR has_function_privilege('authenticated', 'public.prune_analytics_events(integer)', 'execute') THEN
    RAISE EXCEPTION 'players can prune events';
  END IF;
  IF (SELECT command FROM cron.job WHERE jobname = 'prune-analytics-events') NOT LIKE '%prune_analytics_events()%' THEN
    RAISE EXCEPTION 'the daily job does not call the function';
  END IF;

  RAISE EXCEPTION 'ALL_PASSED_ROLLBACK';
END $$;
