-- Undoes supabase/migrations/20270102180000_user_totals_view.sql. Roll the app back first.
BEGIN;
DROP VIEW IF EXISTS public.v_user_totals;
COMMIT;
