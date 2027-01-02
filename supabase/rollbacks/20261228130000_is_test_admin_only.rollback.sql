-- Undoes supabase/migrations/20261228130000_is_test_admin_only.sql. Run before
-- the measure_and_tidy rollback, which drops the column the trigger reads.
BEGIN;
DROP TRIGGER IF EXISTS tournaments_guard_is_test ON public.tournaments;
DROP FUNCTION IF EXISTS public.guard_tournament_is_test();
COMMIT;
