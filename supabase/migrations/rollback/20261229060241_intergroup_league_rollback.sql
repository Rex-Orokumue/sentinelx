-- Reverses the intergroup league migration. Deploy the previous app version
-- first. Fails, changing nothing, while any tournament still has format
-- 'intergroup': delete or convert those cups yourself before running it.
-- Dropping the columns discards side assignments and side names.
BEGIN;

ALTER TABLE public.tournaments DROP CONSTRAINT tournaments_format_check;
ALTER TABLE public.tournaments ADD CONSTRAINT tournaments_format_check
  CHECK (format IN ('group_knockout', 'round_robin'));

ALTER TABLE public.tournament_registrations DROP COLUMN side;

ALTER TABLE public.tournaments
  DROP COLUMN side_a_name,
  DROP COLUMN side_b_name;

COMMIT;
