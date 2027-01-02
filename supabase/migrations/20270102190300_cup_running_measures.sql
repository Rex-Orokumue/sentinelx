-- Spec 1b section 9: how cups run once deadlines and confirmation exist.

-- The proposal columns are cleared when a match is decided, so keep whether the
-- decision followed the proposal.
ALTER TABLE public.matches
  ADD COLUMN walkover_outcome text CHECK (walkover_outcome IN ('confirmed', 'overridden'));

CREATE FUNCTION public.record_walkover_outcome() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.walkover_proposed_side IS NOT NULL AND OLD.status IN ('scheduled', 'live')
     AND NEW.status IN ('completed', 'forfeited') THEN
    NEW.walkover_outcome := CASE
      WHEN OLD.walkover_proposed_side = 'none'
           AND (NEW.status = 'forfeited' OR NEW.resolution = 'no_show_draw') THEN 'confirmed'
      WHEN NEW.resolution = 'walkover'
           AND OLD.walkover_proposed_side = CASE WHEN NEW.score_a > NEW.score_b THEN 'a' ELSE 'b' END THEN 'confirmed'
      ELSE 'overridden'
    END;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER record_walkover_outcome BEFORE UPDATE OF status ON public.matches
  FOR EACH ROW EXECUTE FUNCTION public.record_walkover_outcome();
REVOKE ALL ON FUNCTION public.record_walkover_outcome() FROM PUBLIC, anon, authenticated;

-- One row per real cup that has started or finished.
CREATE VIEW public.v_cup_running WITH (security_invoker = true) AS
SELECT t.id AS tournament_id, t.title, c.tournament_start,
       -- Days the last result landed after the planned end date.
       CASE WHEN c.status = 'completed' AND c.tournament_end IS NOT NULL THEN
         greatest((m.last_completed AT TIME ZONE 'Africa/Lagos')::date
                  - (c.tournament_end AT TIME ZONE 'Africa/Lagos')::date, 0) END AS overrun_days,
       coalesce(m.fixtures, 0) AS fixtures,
       round(100.0 * m.in_time / nullif(m.with_deadline, 0), 1) AS played_in_time_pct,
       round(100.0 * m.no_shows / nullif(m.decided, 0), 1) AS noshow_pct,
       coalesce(m.proposals_confirmed, 0) AS proposals_confirmed,
       coalesce(m.proposals_overridden, 0) AS proposals_overridden,
       m.hours_to_resolve,
       coalesce(r.asked, 0) AS asked,
       round(100.0 * r.confirmed / nullif(r.asked, 0), 1) AS confirmed_pct,
       coalesce(r.released, 0) AS released,
       coalesce(r.refilled, 0) AS refilled,
       coalesce(r.offers, 0) AS offers
  FROM public.v_real_tournaments t
  JOIN public.tournaments c ON c.id = t.id
  LEFT JOIN LATERAL (
    SELECT count(*)::int AS fixtures,
           max(completed_at) AS last_completed,
           count(*) FILTER (WHERE status = 'completed' AND resolution IS NULL AND play_by IS NOT NULL)::int AS with_deadline,
           count(*) FILTER (WHERE status = 'completed' AND resolution IS NULL AND completed_at <= play_by)::int AS in_time,
           count(*) FILTER (WHERE status IN ('completed', 'forfeited'))::int AS decided,
           count(*) FILTER (WHERE status = 'forfeited' OR resolution IS NOT NULL)::int AS no_shows,
           count(*) FILTER (WHERE walkover_outcome = 'confirmed')::int AS proposals_confirmed,
           count(*) FILTER (WHERE walkover_outcome = 'overridden')::int AS proposals_overridden,
           round((avg(extract(epoch FROM completed_at - play_by))
                  FILTER (WHERE (status = 'forfeited' OR resolution IS NOT NULL) AND completed_at > play_by) / 3600.0)::numeric, 1)
             AS hours_to_resolve
      FROM public.matches
     WHERE tournament_id = t.id AND status NOT IN ('bye', 'cancelled')
  ) m ON true
  LEFT JOIN LATERAL (
    SELECT count(confirm_requested_at)::int AS asked,
           count(*) FILTER (WHERE confirm_requested_at IS NOT NULL AND confirmed_at IS NOT NULL)::int AS confirmed,
           count(release_reason)::int AS released,
           count(offered_at)::int AS offers,
           count(*) FILTER (WHERE offered_at IS NOT NULL AND status = 'active')::int AS refilled
      FROM public.tournament_registrations
     WHERE tournament_id = t.id
  ) r ON true
 WHERE c.status IN ('registration_closed', 'active', 'completed');

-- Supabase grants new views to every API role by default.
REVOKE ALL ON public.v_cup_running FROM anon, authenticated;

NOTIFY pgrst, 'reload schema';
