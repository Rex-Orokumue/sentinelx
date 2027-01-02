-- expire_unconfirmed_signups() is SECURITY DEFINER and deletes accounts, yet
-- every API role could call it through /rest/v1/rpc. The hourly pg_cron job runs
-- as postgres, which owns the function, so it is unaffected.
-- Assertion: supabase/tests/expire_signups_execute.sql
REVOKE EXECUTE ON FUNCTION public.expire_unconfirmed_signups() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_unconfirmed_signups() TO service_role;
