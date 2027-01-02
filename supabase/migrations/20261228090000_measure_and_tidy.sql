-- Measure and tidy (Spec 0): growth events, cron heartbeats, test-cup flag and metric views.
-- Additive only. Rollback: supabase/rollbacks/20261228090000_measure_and_tidy.rollback.sql

ALTER TABLE public.tournaments ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;

-- Events no existing table records. Written only by the service role (POST /api/events).
CREATE TABLE public.analytics_events (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text        NOT NULL CHECK (name IN (
               'cup_page_view','join_click','signup_start','signup_step','share_click','card_link_visit')),
  anon_id    text        NOT NULL,
  user_id    uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  path       text,
  locale     text,
  props      jsonb       NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.analytics_events (name, created_at DESC);
CREATE INDEX ON public.analytics_events (anon_id, created_at DESC);
ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;
-- No policies and no grants: the dashboard reads with the service role.
REVOKE ALL ON public.analytics_events FROM anon, authenticated;

CREATE TABLE public.cron_heartbeats (
  job        text        PRIMARY KEY,
  last_ok_at timestamptz,
  last_status text,
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cron_heartbeats ENABLE ROW LEVEL SECURITY;  -- no policies: service role only
REVOKE ALL ON public.cron_heartbeats FROM anon, authenticated;

-- The service role cannot read auth.users, and the views below run with the caller's
-- rights, so they get the four columns they need through this function.
CREATE FUNCTION public.analytics_auth_users()
RETURNS TABLE (id uuid, created_at timestamptz, email_confirmed_at timestamptz, last_sign_in_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT u.id, u.created_at, u.email_confirmed_at, u.last_sign_in_at FROM auth.users u $$;
REVOKE ALL ON FUNCTION public.analytics_auth_users() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_auth_users() TO service_role;

-- Weeks and days are Lagos weeks and days.
CREATE VIEW public.v_real_tournaments WITH (security_invoker = true) AS
  SELECT id, game_id, title, slug, status, max_players, tournament_start
  FROM public.tournaments WHERE NOT is_test;

CREATE VIEW public.v_weekly_active_players WITH (security_invoker = true) AS
WITH activity AS (
  SELECT r.player_id, r.registered_at AS at, false AS playing
    FROM public.tournament_registrations r JOIN public.v_real_tournaments t ON t.id = r.tournament_id
   WHERE r.payment_status = 'paid'
  UNION ALL
  SELECT c.player_id, c.checked_in_at, true
    FROM public.match_check_ins c JOIN public.matches m ON m.id = c.match_id
    JOIN public.v_real_tournaments t ON t.id = m.tournament_id
  UNION ALL
  SELECT s.submitted_by, s.created_at, true
    FROM public.match_results s JOIN public.matches m ON m.id = s.match_id
    JOIN public.v_real_tournaments t ON t.id = m.tournament_id
)
SELECT date_trunc('week', at AT TIME ZONE 'Africa/Lagos')::date AS week_start,
       count(DISTINCT player_id)::int AS entered_active,
       (count(DISTINCT player_id) FILTER (WHERE playing))::int AS playing_active
  FROM activity GROUP BY 1;

CREATE VIEW public.v_signup_funnel_weekly WITH (security_invoker = true) AS
WITH starts AS (
  SELECT date_trunc('week', created_at AT TIME ZONE 'Africa/Lagos')::date AS week_start,
         count(DISTINCT anon_id)::int AS signup_starts
    FROM public.analytics_events WHERE name = 'signup_start' GROUP BY 1
), accounts AS (
  SELECT date_trunc('week', u.created_at AT TIME ZONE 'Africa/Lagos')::date AS week_start,
         count(*)::int AS confirmed,
         (count(*) FILTER (WHERE p.profile_completed_at IS NOT NULL))::int AS profile_completed,
         (count(*) FILTER (WHERE EXISTS (
            SELECT 1 FROM public.tournament_registrations r
              JOIN public.v_real_tournaments t ON t.id = r.tournament_id
             WHERE r.player_id = u.id AND r.payment_status = 'paid'
               AND r.registered_at < u.created_at + interval '7 days')))::int AS entered_within_7d
    FROM public.analytics_auth_users() u JOIN public.profiles p ON p.id = u.id
   WHERE u.email_confirmed_at IS NOT NULL GROUP BY 1
)
SELECT week_start,
       coalesce(s.signup_starts, 0) AS signup_starts,
       coalesce(a.confirmed, 0) AS confirmed,
       coalesce(a.profile_completed, 0) AS profile_completed,
       coalesce(a.entered_within_7d, 0) AS entered_within_7d
  FROM starts s FULL JOIN accounts a USING (week_start);

-- Cups that have actually started: not draft, cancelled, upcoming or undated.
CREATE VIEW public.v_cup_fill WITH (security_invoker = true) AS
WITH entries AS (
  SELECT r.player_id, t.id AS tournament_id, t.tournament_start
    FROM public.tournament_registrations r JOIN public.v_real_tournaments t ON t.id = r.tournament_id
   WHERE r.payment_status = 'paid'
)
SELECT t.id AS tournament_id, t.title, t.slug, t.tournament_start, t.max_players,
       count(e.player_id)::int AS entrants,
       round(100.0 * count(e.player_id) / nullif(t.max_players, 0), 1) AS fill_pct,
       (count(e.player_id) FILTER (WHERE x.returning))::int AS returning_entrants,
       round(100.0 * count(e.player_id) FILTER (WHERE x.returning) / nullif(count(e.player_id), 0), 1) AS returning_pct
  FROM public.v_real_tournaments t
  LEFT JOIN entries e ON e.tournament_id = t.id
  LEFT JOIN LATERAL (SELECT EXISTS (
         SELECT 1 FROM entries p WHERE p.player_id = e.player_id AND p.tournament_start < t.tournament_start
       ) AS returning) x ON true
 WHERE t.status NOT IN ('draft', 'cancelled') AND t.tournament_start <= now()
 GROUP BY t.id, t.title, t.slug, t.tournament_start, t.max_players;

-- cups_entered = 0 is "signed up, never entered".
CREATE VIEW public.v_repeat_play WITH (security_invoker = true) AS
SELECT cups_entered, count(*)::int AS players
  FROM (SELECT p.id, count(t.id)::int AS cups_entered
          FROM public.profiles p
          LEFT JOIN public.tournament_registrations r ON r.player_id = p.id AND r.payment_status = 'paid'
          LEFT JOIN public.v_real_tournaments t ON t.id = r.tournament_id
         GROUP BY p.id) per_player
 GROUP BY cups_entered;

-- A request is "due" once resolved or older than 24h, so a stuck one counts against the promise.
CREATE VIEW public.v_payout_sla WITH (security_invoker = true) AS
WITH w AS (
  SELECT date_trunc('week', requested_at AT TIME ZONE 'Africa/Lagos')::date AS week_start,
         requested_at, resolved_at,
         extract(epoch FROM resolved_at - requested_at) / 3600.0 AS hours
    FROM public.withdrawal_requests
)
SELECT week_start,
       count(*)::int AS requests,
       count(resolved_at)::int AS resolved,
       round(percentile_cont(0.5) WITHIN GROUP (ORDER BY hours)::numeric, 1) AS median_hours,
       round(percentile_cont(0.9) WITHIN GROUP (ORDER BY hours)::numeric, 1) AS p90_hours,
       (count(*) FILTER (WHERE hours <= 24))::int AS within_24h,
       round(100.0 * count(*) FILTER (WHERE hours <= 24)
             / nullif(count(*) FILTER (WHERE resolved_at IS NOT NULL OR requested_at < now() - interval '24 hours'), 0), 1)
         AS pct_within_24h
  FROM w GROUP BY week_start;

CREATE VIEW public.v_cup_cadence WITH (security_invoker = true) AS
WITH started AS (
  SELECT id, title, tournament_start, (tournament_start AT TIME ZONE 'Africa/Lagos')::date AS day
    FROM public.v_real_tournaments
   WHERE status NOT IN ('draft', 'cancelled') AND tournament_start <= now()
)
SELECT id AS tournament_id, title, tournament_start,
       day - lag(day) OVER (ORDER BY tournament_start, id) AS days_since_previous,
       (now() AT TIME ZONE 'Africa/Lagos')::date - day AS days_since_start
  FROM started;

CREATE VIEW public.v_profile_completion_gap WITH (security_invoker = true) AS
SELECT (count(*) FILTER (WHERE u.last_sign_in_at IS NULL OR u.last_sign_in_at < now() - interval '30 days'))::int AS dormant,
       (count(*) FILTER (WHERE u.last_sign_in_at >= now() - interval '30 days'))::int AS recent
  FROM public.analytics_auth_users() u JOIN public.profiles p ON p.id = u.id
 WHERE u.email_confirmed_at IS NOT NULL AND p.profile_completed_at IS NULL AND p.deleted_at IS NULL;

-- Supabase grants new views to every API role by default.
REVOKE ALL ON public.v_real_tournaments, public.v_weekly_active_players, public.v_signup_funnel_weekly,
  public.v_cup_fill, public.v_repeat_play, public.v_payout_sla, public.v_cup_cadence,
  public.v_profile_completion_gap FROM anon, authenticated;

DO $$
BEGIN
  PERFORM cron.unschedule('prune-analytics-events');
EXCEPTION WHEN others THEN NULL;
END $$;

SELECT cron.schedule(
  'prune-analytics-events',
  '20 3 * * *',
  $$ DELETE FROM public.analytics_events WHERE created_at < now() - interval '13 months' $$
);
