BEGIN;

DROP VIEW IF EXISTS public.v_cup_running;
DROP TRIGGER IF EXISTS record_walkover_outcome ON public.matches;
DROP FUNCTION IF EXISTS public.record_walkover_outcome();
ALTER TABLE public.matches DROP COLUMN IF EXISTS walkover_outcome;
NOTIFY pgrst, 'reload schema';

COMMIT;
