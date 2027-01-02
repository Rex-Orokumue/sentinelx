-- Moderators can update tournaments, but only admins decide which cups are
-- tests. Writes with no signed-in user (service role, SQL editor) are allowed.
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

DROP TRIGGER IF EXISTS tournaments_guard_is_test ON public.tournaments;
CREATE TRIGGER tournaments_guard_is_test
  BEFORE INSERT OR UPDATE ON public.tournaments
  FOR EACH ROW EXECUTE FUNCTION public.guard_tournament_is_test();
