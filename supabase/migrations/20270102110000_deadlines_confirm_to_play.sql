-- Spec 1b: play-by deadlines, no-show reports, walkover proposals,
-- confirm-to-play and waitlist offers. Additive: a match with no play_by and a
-- cup with requires_confirmation = false behave exactly as before.

ALTER TABLE public.matches
  ADD COLUMN play_by timestamptz,
  ADD COLUMN walkover_proposed_side text CHECK (walkover_proposed_side IN ('a', 'b', 'none')),
  ADD COLUMN walkover_proposed_reason text,
  ADD COLUMN walkover_proposed_at timestamptz;
CREATE INDEX matches_walkover_proposed_idx ON public.matches (walkover_proposed_at) WHERE walkover_proposed_at IS NOT NULL;

ALTER TABLE public.tournaments ADD COLUMN requires_confirmation boolean NOT NULL DEFAULT false;

ALTER TABLE public.tournament_registrations
  ADD COLUMN confirm_requested_at timestamptz,
  ADD COLUMN confirmed_at timestamptz,
  ADD COLUMN confirm_note text CHECK (char_length(confirm_note) <= 500),
  ADD COLUMN release_reason text CHECK (char_length(release_reason) <= 500),
  ADD COLUMN offered_at timestamptz,
  ADD COLUMN offer_expires_at timestamptz;

CREATE TABLE public.match_noshow_reports (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id          uuid        NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  reporter_id       uuid        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reported_side     text        NOT NULL CHECK (reported_side IN ('a', 'b')),
  check_in_snapshot jsonb       NOT NULL DEFAULT '[]'::jsonb,
  created_at        timestamptz NOT NULL DEFAULT now(),
  response_note     text        CHECK (char_length(response_note) <= 300),
  responded_at      timestamptz,
  UNIQUE (match_id, reporter_id)
);

-- Reads: the two sides and staff. Writes: service role only.
ALTER TABLE public.match_noshow_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.match_noshow_reports FROM anon, authenticated;
GRANT SELECT ON public.match_noshow_reports TO authenticated;
CREATE POLICY "match_noshow_reports_participant_read" ON public.match_noshow_reports
  FOR SELECT TO authenticated
  USING (
    public.is_staff() OR EXISTS (
      SELECT 1 FROM public.matches m
       WHERE m.id = match_noshow_reports.match_id
         AND (
           (SELECT auth.uid()) IN (m.player_a_id, m.player_b_id)
           OR EXISTS (
             SELECT 1 FROM public.squad_members sm
              WHERE sm.squad_id IN (m.team_a_id, m.team_b_id) AND sm.player_id = (SELECT auth.uid())
           )
         )
    )
  );

-- A kick-off may now be agreed anywhere up to the play-by deadline.
CREATE OR REPLACE FUNCTION public.match_window_end(p_match public.matches)
RETURNS timestamptz
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(p_match.play_by, p_match.scheduled_at + make_interval(days => t.round_gap_days))
    FROM tournaments t WHERE t.id = p_match.tournament_id;
$$;

-- Keep the deadline and any proposal honest when a match changes: moving the
-- date moves the deadline with it; a closed or moved match loses its proposal.
CREATE FUNCTION public.sync_match_deadline() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.scheduled_at IS DISTINCT FROM OLD.scheduled_at AND NEW.play_by IS NOT DISTINCT FROM OLD.play_by
     AND OLD.play_by IS NOT NULL THEN
    NEW.play_by := CASE WHEN NEW.scheduled_at IS NULL THEN NULL
                        ELSE NEW.scheduled_at + (OLD.play_by - OLD.scheduled_at) END;
  END IF;
  IF NEW.status NOT IN ('scheduled', 'live') OR NEW.scheduled_at IS DISTINCT FROM OLD.scheduled_at
     OR NEW.play_by IS DISTINCT FROM OLD.play_by THEN
    NEW.walkover_proposed_side := NULL;
    NEW.walkover_proposed_reason := NULL;
    NEW.walkover_proposed_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;
-- Named to fire before matches_drop_stale_agreed_time (triggers run in name
-- order), which must judge the agreed time against the moved deadline.
CREATE TRIGGER matches_deadline_sync BEFORE UPDATE OF scheduled_at, play_by, status ON public.matches
  FOR EACH ROW EXECUTE FUNCTION public.sync_match_deadline();

CREATE FUNCTION public.clear_walkover_proposal_on_result() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE matches SET walkover_proposed_side = NULL, walkover_proposed_reason = NULL, walkover_proposed_at = NULL
   WHERE id = NEW.match_id AND walkover_proposed_at IS NOT NULL;
  RETURN NEW;
END;
$$;
CREATE TRIGGER clear_walkover_proposal AFTER INSERT ON public.match_results
  FOR EACH ROW EXECUTE FUNCTION public.clear_walkover_proposal_on_result();

-- New fixtures in a cup with automatic round dates get a play-by deadline one
-- round after their date. Cups scheduled by hand get none.
CREATE FUNCTION public.set_match_play_by() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.play_by IS NULL AND NEW.scheduled_at IS NOT NULL THEN
    SELECT NEW.scheduled_at + make_interval(days => t.round_gap_days) INTO NEW.play_by
      FROM tournaments t WHERE t.id = NEW.tournament_id AND t.round_start_date IS NOT NULL;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER set_match_play_by BEFORE INSERT ON public.matches
  FOR EACH ROW EXECUTE FUNCTION public.set_match_play_by();
REVOKE ALL ON FUNCTION public.set_match_play_by() FROM PUBLIC, anon, authenticated;

-- "I'm in". The entrant themself, or staff on their behalf with a note.
CREATE FUNCTION public.confirm_registration(p_reg uuid, p_actor uuid, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_reg tournament_registrations%ROWTYPE;
  v_staff boolean;
BEGIN
  SELECT * INTO v_reg FROM tournament_registrations WHERE id = p_reg FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'not_found'); END IF;
  v_staff := EXISTS (SELECT 1 FROM user_roles WHERE user_id = p_actor AND role IN ('admin', 'moderator'));
  IF v_reg.player_id <> p_actor AND NOT v_staff THEN RETURN jsonb_build_object('status', 'not_owner'); END IF;
  IF v_reg.status <> 'active' OR v_reg.payment_status <> 'paid' THEN
    RETURN jsonb_build_object('status', 'not_active');
  END IF;
  IF v_reg.confirmed_at IS NOT NULL THEN RETURN jsonb_build_object('status', 'already'); END IF;
  UPDATE tournament_registrations SET confirmed_at = now(), confirm_note = left(p_note, 500) WHERE id = p_reg;
  RETURN jsonb_build_object('status', 'ok', 'tournament_id', v_reg.tournament_id);
END;
$$;

-- Release an entry and give back what was paid, in one transaction. Safe to call
-- again: only an active, paid, unreleased row does anything.
CREATE FUNCTION public.release_unconfirmed_registration(p_reg uuid, p_reason text DEFAULT 'unconfirmed')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_reg tournament_registrations%ROWTYPE;
  v_t tournaments%ROWTYPE;
  v_naira integer;
  v_net integer;
  v_coins integer;
BEGIN
  SELECT * INTO v_reg FROM tournament_registrations WHERE id = p_reg FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'not_found'); END IF;
  SELECT * INTO v_t FROM tournaments WHERE id = v_reg.tournament_id FOR UPDATE;
  IF v_reg.status <> 'active' OR v_reg.payment_status <> 'paid' OR v_t.entry_unit <> 'solo'
     OR v_t.status NOT IN ('registration_open', 'registration_closed') THEN
    RETURN jsonb_build_object('status', 'not_releasable');
  END IF;
  -- Invitation payments live in their own flow, which does not know about a release.
  IF v_t.invitation_only THEN
    RETURN jsonb_build_object('status', 'invitation_entry');
  END IF;
  IF p_reason = 'unconfirmed' AND v_reg.confirmed_at IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'confirmed');
  END IF;
  -- Reassigning fixtures or a points-race place is the substitute flow's job, not this one's.
  IF EXISTS (SELECT 1 FROM matches WHERE tournament_id = v_reg.tournament_id)
     OR EXISTS (SELECT 1 FROM tournament_entrants WHERE tournament_id = v_reg.tournament_id) THEN
    RETURN jsonb_build_object('status', 'fixtures_exist');
  END IF;

  -- What money actually came in. An entry fee with no record of it is left for
  -- an admin rather than guessed at.
  v_net := greatest(coalesce(v_t.registration_fee, 0) - coalesce(v_reg.coin_discount_naira, 0), 0);
  IF v_reg.fee_waived OR v_reg.payment_source = 'free' THEN
    v_naira := 0;
  ELSE
    SELECT amount INTO v_naira FROM manual_tournament_payments WHERE registration_id = p_reg;
    IF v_naira IS NULL THEN
      SELECT -amount INTO v_naira FROM wallet_transactions
       WHERE type = 'registration_entry' AND reference_id = p_reg;
    END IF;
    -- The fee recorded when the entry was paid, never today's fee.
    IF v_naira IS NULL THEN v_naira := v_reg.fee_paid_naira; END IF;
    IF v_naira IS NULL THEN
      IF v_net = 0 AND v_reg.paystack_reference IS NULL AND v_reg.paid_attempt_id IS NULL THEN
        v_naira := 0;
      ELSE
        RETURN jsonb_build_object('status', 'needs_admin');
      END IF;
    END IF;
  END IF;
  v_coins := coalesce(v_reg.coins_used, 0);

  UPDATE tournament_registrations
     SET status = 'removed', payment_status = 'refunded', release_reason = left(p_reason, 500)
   WHERE id = p_reg;

  IF v_naira > 0 THEN
    IF wallet_apply(v_reg.player_id, v_naira, 'admin_credit', p_reg, 'confirm_release:' || p_reg, 'refund') IS NULL THEN
      RAISE EXCEPTION 'release refund failed for %', p_reg;
    END IF;
  END IF;
  IF v_coins > 0 THEN
    IF coin_apply(v_reg.player_id, v_coins, 'entry_discount_refund', p_reg, 'Entry released: coins returned', true) IS NULL THEN
      RAISE EXCEPTION 'release coin refund failed for %', p_reg;
    END IF;
  END IF;

  RETURN jsonb_build_object('status', 'released', 'naira', v_naira, 'coins', v_coins,
    'player_id', v_reg.player_id, 'tournament_id', v_reg.tournament_id);
END;
$$;

-- Hold one freed spot for the earliest waitlisted player. Free cups only: a paid
-- cup needs the payment path, which cannot yet activate a waitlisted entry.
CREATE FUNCTION public.offer_waitlist_spot(p_tournament uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_t tournaments%ROWTYPE;
  v_taken integer;
  v_held integer;
  v_reg tournament_registrations%ROWTYPE;
  v_expires timestamptz := now() + interval '12 hours';
BEGIN
  SELECT * INTO v_t FROM tournaments WHERE id = p_tournament FOR UPDATE;
  IF NOT FOUND OR v_t.registration_fee <> 0 OR v_t.entry_unit <> 'solo' OR v_t.max_players IS NULL
     OR v_t.status NOT IN ('registration_open', 'registration_closed')
     OR EXISTS (SELECT 1 FROM matches WHERE tournament_id = p_tournament)
     OR EXISTS (SELECT 1 FROM tournament_entrants WHERE tournament_id = p_tournament) THEN
    RETURN jsonb_build_object('status', 'not_eligible');
  END IF;
  SELECT count(*) INTO v_taken FROM tournament_registrations
   WHERE tournament_id = p_tournament AND status = 'active' AND payment_status = 'paid';
  SELECT count(*) INTO v_held FROM tournament_registrations
   WHERE tournament_id = p_tournament AND status = 'waitlisted' AND offer_expires_at > now();
  IF v_taken + v_held >= v_t.max_players THEN RETURN jsonb_build_object('status', 'full'); END IF;

  SELECT * INTO v_reg FROM tournament_registrations
   WHERE tournament_id = p_tournament AND status = 'waitlisted' AND offered_at IS NULL
   ORDER BY registered_at, id LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'none'); END IF;

  UPDATE tournament_registrations SET offered_at = now(), offer_expires_at = v_expires WHERE id = v_reg.id;
  RETURN jsonb_build_object('status', 'offered', 'registration_id', v_reg.id,
    'player_id', v_reg.player_id, 'expires_at', v_expires);
END;
$$;

CREATE FUNCTION public.accept_waitlist_offer(p_reg uuid, p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_reg tournament_registrations%ROWTYPE;
  v_t tournaments%ROWTYPE;
  v_taken integer;
BEGIN
  SELECT * INTO v_reg FROM tournament_registrations WHERE id = p_reg;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'not_found'); END IF;
  IF v_reg.player_id <> p_actor THEN RETURN jsonb_build_object('status', 'not_owner'); END IF;
  SELECT * INTO v_t FROM tournaments WHERE id = v_reg.tournament_id FOR UPDATE;
  SELECT * INTO v_reg FROM tournament_registrations WHERE id = p_reg FOR UPDATE;
  IF v_reg.status = 'active' AND v_reg.payment_status = 'paid' THEN
    RETURN jsonb_build_object('status', 'already');
  END IF;
  IF v_reg.status <> 'waitlisted' OR v_reg.offer_expires_at IS NULL OR v_reg.offer_expires_at <= now() THEN
    RETURN jsonb_build_object('status', 'expired');
  END IF;
  IF v_t.registration_fee <> 0 OR v_t.status NOT IN ('registration_open', 'registration_closed')
     OR EXISTS (SELECT 1 FROM matches WHERE tournament_id = v_t.id)
     OR EXISTS (SELECT 1 FROM tournament_entrants WHERE tournament_id = v_t.id) THEN
    RETURN jsonb_build_object('status', 'not_eligible');
  END IF;
  SELECT count(*) INTO v_taken FROM tournament_registrations
   WHERE tournament_id = v_t.id AND status = 'active' AND payment_status = 'paid';
  IF v_taken >= v_t.max_players THEN RETURN jsonb_build_object('status', 'full'); END IF;

  UPDATE tournament_registrations
     SET status = 'active', payment_status = 'paid', offer_expires_at = NULL, confirmed_at = now()
   WHERE id = p_reg;
  RETURN jsonb_build_object('status', 'ok', 'tournament_id', v_t.id);
END;
$$;

-- What came in for a Paystack entry, fixed at the moment it was paid.
ALTER TABLE public.tournament_registrations ADD COLUMN fee_paid_naira integer;
CREATE FUNCTION public.record_entry_fee() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.payment_status <> 'paid' OR NEW.paystack_reference IS NULL OR coalesce(NEW.fee_waived, false) THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.payment_status = 'paid' THEN RETURN NEW; END IF;
  END IF;
  SELECT greatest(t.registration_fee - coalesce(NEW.coin_discount_naira, 0), 0) INTO NEW.fee_paid_naira
    FROM tournaments t WHERE t.id = NEW.tournament_id;
  RETURN NEW;
END;
$$;
CREATE TRIGGER record_entry_fee BEFORE INSERT OR UPDATE OF payment_status ON public.tournament_registrations
  FOR EACH ROW EXECUTE FUNCTION public.record_entry_fee();
REVOKE ALL ON FUNCTION public.record_entry_fee() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.sync_match_deadline() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.clear_walkover_proposal_on_result() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.confirm_registration(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_unconfirmed_registration(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.offer_waitlist_spot(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.accept_waitlist_offer(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_registration(uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_unconfirmed_registration(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.offer_waitlist_spot(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.accept_waitlist_offer(uuid, uuid) TO service_role;

ALTER TABLE public.player_notifications DROP CONSTRAINT player_notifications_type_check;
ALTER TABLE public.player_notifications ADD CONSTRAINT player_notifications_type_check
  CHECK (type = ANY (ARRAY[
    'listing_approved','listing_removed','listing_deleted','listing_sold','withdrawal_paid',
    'withdrawal_rejected','result_confirmed','referral_credited','friend_request','wallet_credited',
    'player_disqualified','noshow_needs_decision','buy_request_in_progress','buy_request_fulfilled',
    'buy_request_closed','masters_invitation','champions_cup_invitation','invitation_accepted',
    'invitation_expired_cascade','tier_upgraded','achievement_unlocked','fixture_assigned',
    'prize_credited','match_reminder','tournament_announced','new_announcement','post_comment',
    'post_reaction','wager_settled','bracket_released','withdrawal_pending','exchange_listing_pending',
    'result_needs_review','result_disputed','result_no_submission','status_from_friend','status_viewed',
    'status_removed','direct_message','new_follower','result_submitted','chat_budget_alert',
    'match_time_proposed','match_time_agreed',
    'noshow_reported','match_deadline','confirm_to_play','spot_offered','spot_released'
  ]::text[]));

-- The new confirm-to-play job reports a heartbeat; it must then be scheduled.
INSERT INTO public.cron_heartbeats (job, last_status) VALUES ('confirm-to-play', 'pending')
ON CONFLICT (job) DO NOTHING;

NOTIFY pgrst, 'reload schema';
