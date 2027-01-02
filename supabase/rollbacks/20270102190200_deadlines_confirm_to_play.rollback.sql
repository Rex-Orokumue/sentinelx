-- Run only after the app that uses these objects has been rolled back.
-- Money already refunded by a release stays refunded: this does not undo ledger rows.
BEGIN;

DROP FUNCTION IF EXISTS public.accept_waitlist_offer(uuid, uuid);
DROP FUNCTION IF EXISTS public.offer_waitlist_spot(uuid);
DROP FUNCTION IF EXISTS public.release_unconfirmed_registration(uuid, text);
DROP FUNCTION IF EXISTS public.confirm_registration(uuid, uuid, text);
DROP TRIGGER IF EXISTS set_match_play_by ON public.matches;
DROP FUNCTION IF EXISTS public.set_match_play_by();
DROP TRIGGER IF EXISTS clear_walkover_proposal ON public.match_results;
DROP FUNCTION IF EXISTS public.clear_walkover_proposal_on_result();
DROP TRIGGER IF EXISTS matches_deadline_sync ON public.matches;
DROP TRIGGER IF EXISTS record_entry_fee ON public.tournament_registrations;
DROP FUNCTION IF EXISTS public.record_entry_fee();
DROP FUNCTION IF EXISTS public.sync_match_deadline();

CREATE OR REPLACE FUNCTION public.match_window_end(p_match public.matches)
RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_match.scheduled_at + make_interval(days => t.round_gap_days)
    FROM tournaments t WHERE t.id = p_match.tournament_id;
$$;

DROP TABLE IF EXISTS public.match_noshow_reports;
ALTER TABLE public.tournament_registrations
  DROP COLUMN IF EXISTS confirm_requested_at, DROP COLUMN IF EXISTS confirmed_at, DROP COLUMN IF EXISTS confirm_note,
  DROP COLUMN IF EXISTS release_reason, DROP COLUMN IF EXISTS offered_at, DROP COLUMN IF EXISTS offer_expires_at,
  DROP COLUMN IF EXISTS fee_paid_naira;
ALTER TABLE public.tournaments DROP COLUMN IF EXISTS requires_confirmation;
ALTER TABLE public.matches
  DROP COLUMN IF EXISTS play_by, DROP COLUMN IF EXISTS walkover_proposed_side,
  DROP COLUMN IF EXISTS walkover_proposed_reason, DROP COLUMN IF EXISTS walkover_proposed_at;
-- The widened player_notifications_type_check is left in place: rows of the new types may exist.
DELETE FROM public.cron_heartbeats WHERE job = 'confirm-to-play';

COMMIT;
