-- Undoes supabase/migrations/20261228090000_measure_and_tidy.sql.
-- DESTROYS collected analytics events, heartbeats and every is_test flag.
-- Roll the app back first: code that reads is_test fails once the column is gone.
BEGIN;

DO $$
BEGIN
  PERFORM cron.unschedule('prune-analytics-events');
EXCEPTION WHEN others THEN NULL;
END $$;

DROP VIEW IF EXISTS public.v_profile_completion_gap, public.v_cup_cadence, public.v_payout_sla,
  public.v_repeat_play, public.v_cup_fill, public.v_signup_funnel_weekly, public.v_weekly_active_players;
DROP VIEW IF EXISTS public.v_real_tournaments;
DROP FUNCTION IF EXISTS public.analytics_auth_users();
DROP TABLE IF EXISTS public.cron_heartbeats, public.analytics_events;
ALTER TABLE public.tournaments DROP COLUMN IF EXISTS is_test;

COMMIT;
