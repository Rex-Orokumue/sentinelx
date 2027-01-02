-- Undoes supabase/migrations/20270102190000_fixture_scheduling.sql.
-- Roll the web app back FIRST: it reads matches.agreed_at and tournaments.use_agreed_time.
-- Deletes all proposals, opponent reports and the staff time log.
BEGIN;

DROP TRIGGER IF EXISTS matches_drop_stale_agreed_time ON public.matches;
DROP FUNCTION IF EXISTS public.drop_stale_agreed_time();
DROP FUNCTION IF EXISTS public.propose_match_times(uuid, uuid, timestamptz[]);
DROP FUNCTION IF EXISTS public.respond_match_time(uuid, uuid, uuid, text);
DROP FUNCTION IF EXISTS public.withdraw_match_times(uuid, uuid);
DROP FUNCTION IF EXISTS public.staff_set_agreed_at(uuid, uuid, timestamptz, text);
DROP FUNCTION IF EXISTS public.expire_match_time_proposals(uuid);
DROP FUNCTION IF EXISTS public.match_actor_side(public.matches, uuid);
DROP FUNCTION IF EXISTS public.match_window_end(public.matches);

ALTER TABLE public.matches DROP COLUMN IF EXISTS agreed_proposal_id, DROP COLUMN IF EXISTS agreed_at;
ALTER TABLE public.tournaments DROP COLUMN IF EXISTS use_agreed_time;
DROP TABLE IF EXISTS public.match_reports;
DROP TABLE IF EXISTS public.match_agreed_time_log;
DROP TABLE IF EXISTS public.match_time_proposals;

-- The two bell types are left in player_notifications_type_check: narrowing it
-- would fail while rows of those types exist, and the wider list is harmless.
NOTIFY pgrst, 'reload schema';
COMMIT;
