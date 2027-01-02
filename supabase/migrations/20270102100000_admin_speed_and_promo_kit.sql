-- Spec 1c: cup templates, promo checklist, platform settings, sponsor amounts and the late-payout make-good.
-- Additive, except that sx_coin_transactions accepts one more source.
-- Rollback: supabase/rollbacks/20270102100000_admin_speed_and_promo_kit.rollback.sql

ALTER TABLE public.tournaments
  ADD COLUMN sponsor_name text,
  ADD COLUMN sponsor_amount integer NOT NULL DEFAULT 0 CONSTRAINT tournaments_sponsor_amount_check CHECK (sponsor_amount >= 0);
COMMENT ON COLUMN public.tournaments.sponsor_name IS 'Temporary: Spec 4 replaces this with a sponsors relation.';
COMMENT ON COLUMN public.tournaments.sponsor_amount IS 'Whole naira, for the prize-rule check only. Temporary: Spec 4 replaces it.';

CREATE TABLE public.tournament_templates (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text        NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  game_id     uuid        NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  config      jsonb       NOT NULL,
  created_by  uuid        REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);

CREATE TABLE public.tournament_promo_steps (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id uuid        NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  step_key      text        NOT NULL,
  due_at        timestamptz NOT NULL,
  done_at       timestamptz,
  done_by       uuid        REFERENCES public.profiles(id) ON DELETE SET NULL,
  note          text,
  UNIQUE (tournament_id, step_key)
);

CREATE TABLE public.platform_settings (
  key        text        PRIMARY KEY,
  value      jsonb       NOT NULL,
  updated_by uuid        REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Staff may read; only the service role writes (after the server action has checked the caller).
ALTER TABLE public.tournament_templates   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_promo_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings      ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tournament_templates, public.tournament_promo_steps, public.platform_settings FROM anon, authenticated;
GRANT SELECT ON public.tournament_templates, public.tournament_promo_steps, public.platform_settings TO authenticated;
CREATE POLICY "tournament_templates_staff_select" ON public.tournament_templates FOR SELECT TO authenticated USING (public.is_staff());
CREATE POLICY "tournament_promo_steps_staff_select" ON public.tournament_promo_steps FOR SELECT TO authenticated USING (public.is_staff());
CREATE POLICY "platform_settings_staff_select" ON public.platform_settings FOR SELECT TO authenticated USING (public.is_staff());

-- Append the new source to whatever the live constraint already allows (the
-- databases carry values the repo's older migrations do not list).
DO $$
DECLARE
  def text;
BEGIN
  SELECT pg_get_constraintdef(oid) INTO STRICT def FROM pg_constraint
   WHERE conrelid = 'public.sx_coin_transactions'::regclass AND conname = 'sx_coin_transactions_source_check';
  IF position('payout_make_good' IN def) > 0 THEN RETURN; END IF;
  IF position('ARRAY[' IN def) = 0 THEN RAISE EXCEPTION 'unexpected constraint definition: %', def; END IF;
  ALTER TABLE public.sx_coin_transactions DROP CONSTRAINT sx_coin_transactions_source_check;
  EXECUTE 'ALTER TABLE public.sx_coin_transactions ADD CONSTRAINT sx_coin_transactions_source_check '
    || replace(def, 'ARRAY[', 'ARRAY[''payout_make_good''::text, ');
END $$;

-- One make-good per withdrawal: a second credit fails inside coin_apply and changes nothing.
CREATE UNIQUE INDEX sx_coin_transactions_make_good_once
  ON public.sx_coin_transactions (reference_id) WHERE source = 'payout_make_good';

-- Starts the new job's grace period, so one that is never scheduled is noticed.
INSERT INTO public.cron_heartbeats (job, last_status) VALUES ('payout-watch', 'pending') ON CONFLICT (job) DO NOTHING;
