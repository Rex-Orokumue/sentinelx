-- Two write locks.
-- 1. match_check_ins is written only by the server (service role) after it has checked the
--    match, the player and the time window. Signed-in users can still read it.
-- 2. Only admins can turn on confirm-to-play or the agreed-time check-in on a cup, in
--    addition to is_test. Writes with no signed-in user (service role, SQL editor) are allowed.
-- Rollback: supabase/rollbacks/20270102200000_lock_check_ins_and_admin_flags.rollback.sql
BEGIN;

DROP POLICY IF EXISTS "mci_own_insert" ON public.match_check_ins;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.match_check_ins FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.guard_tournament_is_test()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    IF (CASE WHEN TG_OP = 'INSERT' THEN NEW.is_test ELSE NEW.is_test IS DISTINCT FROM OLD.is_test END) THEN
      RAISE EXCEPTION 'only admins can change is_test' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF (CASE WHEN TG_OP = 'INSERT' THEN NEW.requires_confirmation ELSE NEW.requires_confirmation IS DISTINCT FROM OLD.requires_confirmation END) THEN
      RAISE EXCEPTION 'only admins can change requires_confirmation' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF (CASE WHEN TG_OP = 'INSERT' THEN NEW.use_agreed_time ELSE NEW.use_agreed_time IS DISTINCT FROM OLD.use_agreed_time END) THEN
      RAISE EXCEPTION 'only admins can change use_agreed_time' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
