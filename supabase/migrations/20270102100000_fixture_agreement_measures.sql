-- Spec 1a section 9: how often fixtures get an agreed time, and what it changes.
-- One row per Lagos week of the fixture's scheduled date. Test cups are left out.
CREATE VIEW public.v_fixture_agreement_weekly WITH (security_invoker = true) AS
WITH f AS (
  SELECT m.id, date_trunc('week', m.scheduled_at AT TIME ZONE 'Africa/Lagos')::date AS week_start,
         m.created_at, m.agreed_at, m.status, m.resolution,
         m.player_a_id, m.player_b_id, m.team_a_id, m.team_b_id,
         m.status IN ('completed', 'forfeited') AS decided,
         (m.status = 'forfeited' OR m.resolution IS NOT NULL) AS no_show,
         (m.agreed_at IS NOT NULL AND m.agreed_at + interval '30 minutes' < now()) AS window_closed
    FROM public.matches m
    JOIN public.v_real_tournaments t ON t.id = m.tournament_id
   WHERE m.scheduled_at IS NOT NULL AND m.status NOT IN ('bye', 'cancelled')
     AND coalesce(m.player_a_id, m.team_a_id) IS NOT NULL
     AND coalesce(m.player_b_id, m.team_b_id) IS NOT NULL
), x AS (
  SELECT f.*,
         -- First agreement, whether a player accepted or staff typed it in.
         (SELECT min(at) FROM (
             SELECT min(p.responded_at) AS at FROM public.match_time_proposals p
              WHERE p.match_id = f.id AND p.status = 'accepted'
             UNION ALL
             SELECT min(l.created_at) FROM public.match_agreed_time_log l
              WHERE l.match_id = f.id AND l.agreed_at IS NOT NULL
           ) first) AS agreed_on,
         -- Sides (not people) that checked in inside the window.
         (SELECT count(DISTINCT CASE
                    WHEN c.player_id = f.player_a_id OR EXISTS (SELECT 1 FROM public.squad_members s
                           WHERE s.squad_id = f.team_a_id AND s.player_id = c.player_id) THEN 'a'
                    WHEN c.player_id = f.player_b_id OR EXISTS (SELECT 1 FROM public.squad_members s
                           WHERE s.squad_id = f.team_b_id AND s.player_id = c.player_id) THEN 'b'
                  END)
            FROM public.match_check_ins c
           WHERE c.match_id = f.id
             AND c.checked_in_at BETWEEN f.agreed_at - interval '15 minutes' AND f.agreed_at + interval '30 minutes') AS sides_in_window,
         (SELECT count(DISTINCT p.set_id) FROM public.match_time_proposals p WHERE p.match_id = f.id) AS sets,
         (SELECT count(DISTINCT p.set_id) FROM public.match_time_proposals p
           WHERE p.match_id = f.id AND p.status = 'accepted') AS accepted_sets
    FROM f
)
SELECT week_start,
       count(*)::int AS fixtures,
       count(agreed_at)::int AS agreed,
       round(100.0 * count(agreed_at) / nullif(count(*), 0), 1) AS agreed_pct,
       round(percentile_cont(0.5) WITHIN GROUP (ORDER BY
             CASE WHEN agreed_at IS NOT NULL THEN extract(epoch FROM agreed_on - created_at) / 3600.0 END)::numeric, 1)
         AS median_hours_to_agree,
       round(100.0 * sum(sides_in_window) FILTER (WHERE window_closed)
             / nullif(2 * count(*) FILTER (WHERE window_closed), 0), 1) AS checkin_in_window_pct,
       round(100.0 * count(*) FILTER (WHERE decided AND no_show AND agreed_at IS NOT NULL)
             / nullif(count(*) FILTER (WHERE decided AND agreed_at IS NOT NULL), 0), 1) AS noshow_agreed_pct,
       round(100.0 * count(*) FILTER (WHERE decided AND no_show AND agreed_at IS NULL)
             / nullif(count(*) FILTER (WHERE decided AND agreed_at IS NULL), 0), 1) AS noshow_unagreed_pct,
       sum(sets)::int AS suggestion_sets,
       sum(accepted_sets)::int AS accepted_sets
  FROM x
 GROUP BY week_start;

-- Supabase grants new views to every API role by default.
REVOKE ALL ON public.v_fixture_agreement_weekly FROM anon, authenticated;
