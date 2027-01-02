-- Undoes supabase/migrations/20270102200000_lock_check_ins_and_admin_flags.sql.
-- Restores direct player check-in inserts and the older is_test-only guard.
BEGIN;

GRANT INSERT, UPDATE, DELETE, TRUNCATE ON public.match_check_ins TO anon, authenticated;
DROP POLICY IF EXISTS "mci_own_insert" ON public.match_check_ins;
CREATE POLICY "mci_own_insert" ON public.match_check_ins
  FOR INSERT WITH CHECK (auth.uid() = player_id);

CREATE OR REPLACE FUNCTION public.guard_tournament_is_test()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF (CASE WHEN TG_OP = 'INSERT' THEN NEW.is_test ELSE NEW.is_test IS DISTINCT FROM OLD.is_test END)
     AND auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'only admins can change is_test' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
