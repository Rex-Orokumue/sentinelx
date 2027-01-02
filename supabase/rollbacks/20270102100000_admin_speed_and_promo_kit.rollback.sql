-- Undoes supabase/migrations/20270102100000_admin_speed_and_promo_kit.sql.
-- DESTROYS templates, promo ticks, platform settings and sponsor amounts.
-- Roll the app back first: code that reads these columns fails once they are gone.
-- Make-good coin rows already credited stay, so 'payout_make_good' stays in the source
-- constraint (removing it would fail while such rows exist, and an unused value is harmless).
BEGIN;

DELETE FROM public.cron_heartbeats WHERE job = 'payout-watch';
DROP INDEX IF EXISTS public.sx_coin_transactions_make_good_once;
DROP TABLE IF EXISTS public.tournament_templates, public.tournament_promo_steps, public.platform_settings;
ALTER TABLE public.tournaments DROP COLUMN IF EXISTS sponsor_name, DROP COLUMN IF EXISTS sponsor_amount;

COMMIT;
