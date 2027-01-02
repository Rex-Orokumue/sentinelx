-- Fixture scheduling (spec 1a): agree a kick-off time, per-cup windowed check-in,
-- opponent reports. Additive: nothing changes for a match whose agreed_at is null.

CREATE TABLE public.match_time_proposals (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id      uuid        NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  set_id        uuid        NOT NULL,
  proposed_by   uuid        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  -- Stored so the per-side limit survives a change of squad captain.
  proposer_side text        NOT NULL CHECK (proposer_side IN ('a', 'b')),
  slot_at       timestamptz NOT NULL,
  status        text        NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','accepted','declined','withdrawn','superseded','expired')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  responded_at  timestamptz
);
CREATE INDEX match_time_proposals_match_idx ON public.match_time_proposals (match_id, created_at DESC);
CREATE INDEX match_time_proposals_pending_idx ON public.match_time_proposals (created_at) WHERE status = 'pending';

ALTER TABLE public.matches ADD COLUMN agreed_at timestamptz;
ALTER TABLE public.matches ADD COLUMN agreed_proposal_id uuid REFERENCES public.match_time_proposals(id) ON DELETE SET NULL;
CREATE INDEX matches_agreed_at_idx ON public.matches (agreed_at) WHERE agreed_at IS NOT NULL;

ALTER TABLE public.tournaments ADD COLUMN use_agreed_time boolean NOT NULL DEFAULT false;

-- Who set or cleared a time by hand, and why. A table of its own because
-- matches is publicly readable and the note must not be.
CREATE TABLE public.match_agreed_time_log (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id   uuid        NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  actor_id   uuid        REFERENCES public.profiles(id) ON DELETE SET NULL,
  agreed_at  timestamptz,
  note       text        NOT NULL CHECK (char_length(note) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX match_agreed_time_log_match_idx ON public.match_agreed_time_log (match_id, created_at DESC);

CREATE TABLE public.match_reports (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id        uuid        NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  reporter_id     uuid        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reported_id     uuid        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason_code     text        NOT NULL CHECK (reason_code IN ('harassment','spam','inappropriate','other')),
  note            text        CHECK (char_length(note) <= 500),
  created_at      timestamptz NOT NULL DEFAULT now(),
  resolved_at     timestamptz,
  resolved_by     uuid        REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolution_note text        CHECK (char_length(resolution_note) <= 500)
);
CREATE UNIQUE INDEX match_reports_one_open ON public.match_reports (match_id, reporter_id) WHERE resolved_at IS NULL;
CREATE INDEX match_reports_open_idx ON public.match_reports (created_at) WHERE resolved_at IS NULL;

-- Reads: the two sides (solo players or squad rosters) and staff. Writes: service role only.
ALTER TABLE public.match_time_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_agreed_time_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.match_time_proposals, public.match_agreed_time_log, public.match_reports FROM anon, authenticated;
GRANT SELECT ON public.match_time_proposals, public.match_agreed_time_log, public.match_reports TO authenticated;

CREATE POLICY "match_time_proposals_participant_read" ON public.match_time_proposals
  FOR SELECT TO authenticated
  USING (
    public.is_staff() OR EXISTS (
      SELECT 1 FROM public.matches m
       WHERE m.id = match_time_proposals.match_id
         AND (
           (SELECT auth.uid()) IN (m.player_a_id, m.player_b_id)
           OR EXISTS (
             SELECT 1 FROM public.squad_members sm
              WHERE sm.squad_id IN (m.team_a_id, m.team_b_id) AND sm.player_id = (SELECT auth.uid())
           )
         )
    )
  );
CREATE POLICY "match_agreed_time_log_staff_read" ON public.match_agreed_time_log
  FOR SELECT TO authenticated USING (public.is_staff());
CREATE POLICY "match_reports_staff_read" ON public.match_reports
  FOR SELECT TO authenticated USING (public.is_staff());

-- Which side the actor may act for: the player, or the squad's captain.
-- 'member' = on a roster but not captain; NULL = not in the match.
CREATE OR REPLACE FUNCTION public.match_actor_side(p_match public.matches, p_actor uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_match.player_a_id = p_actor THEN RETURN 'a'; END IF;
  IF p_match.player_b_id = p_actor THEN RETURN 'b'; END IF;
  IF EXISTS (SELECT 1 FROM squads WHERE id = p_match.team_a_id AND captain_id = p_actor) THEN RETURN 'a'; END IF;
  IF EXISTS (SELECT 1 FROM squads WHERE id = p_match.team_b_id AND captain_id = p_actor) THEN RETURN 'b'; END IF;
  IF EXISTS (SELECT 1 FROM squad_members
              WHERE squad_id IN (p_match.team_a_id, p_match.team_b_id) AND player_id = p_actor) THEN
    RETURN 'member';
  END IF;
  RETURN NULL;
END;
$$;

-- A pending set dies when its earliest slot passes or after 24 hours.
CREATE OR REPLACE FUNCTION public.expire_match_time_proposals(p_match uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE match_time_proposals SET status = 'expired'
   WHERE match_id = p_match AND status = 'pending'
     AND set_id IN (
       SELECT set_id FROM match_time_proposals
        WHERE match_id = p_match AND status = 'pending'
          AND (slot_at <= now() OR created_at <= now() - interval '24 hours')
     );
$$;

-- The window a kick-off may fall in ends round_gap_days after the match day.
CREATE OR REPLACE FUNCTION public.match_window_end(p_match public.matches)
RETURNS timestamptz
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_match.scheduled_at + make_interval(days => t.round_gap_days)
    FROM tournaments t WHERE t.id = p_match.tournament_id;
$$;

CREATE OR REPLACE FUNCTION public.propose_match_times(p_match uuid, p_actor uuid, p_slots timestamptz[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  m      matches;
  v_side text;
  v_end  timestamptz;
  v_set  uuid := gen_random_uuid();
BEGIN
  SELECT * INTO m FROM matches WHERE id = p_match FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'not_found'); END IF;

  v_side := match_actor_side(m, p_actor);
  IF v_side IS NULL THEN RETURN jsonb_build_object('status', 'not_participant'); END IF;
  IF v_side = 'member' THEN RETURN jsonb_build_object('status', 'not_captain'); END IF;
  IF m.status NOT IN ('scheduled', 'live') OR m.scheduled_at IS NULL THEN
    RETURN jsonb_build_object('status', 'not_schedulable');
  END IF;
  IF m.agreed_at IS NOT NULL AND now() >= m.agreed_at - interval '15 minutes' THEN
    RETURN jsonb_build_object('status', 'locked');
  END IF;

  v_end := match_window_end(m);
  IF p_slots IS NULL OR coalesce(array_length(p_slots, 1), 0) NOT BETWEEN 1 AND 3
     OR (SELECT count(DISTINCT s) FROM unnest(p_slots) s) <> array_length(p_slots, 1)
     OR EXISTS (SELECT 1 FROM unnest(p_slots) s
                 WHERE s IS NULL OR s < now() + interval '30 minutes' OR s < m.scheduled_at OR s >= v_end) THEN
    RETURN jsonb_build_object('status', 'bad_slots');
  END IF;

  PERFORM expire_match_time_proposals(p_match);
  IF (SELECT count(DISTINCT set_id) FROM match_time_proposals
       WHERE match_id = p_match AND proposer_side = v_side) >= 3 THEN
    RETURN jsonb_build_object('status', 'limit_reached');
  END IF;

  UPDATE match_time_proposals SET status = 'superseded' WHERE match_id = p_match AND status = 'pending';
  INSERT INTO match_time_proposals (match_id, set_id, proposed_by, proposer_side, slot_at)
  SELECT p_match, v_set, p_actor, v_side, s FROM unnest(p_slots) s;

  RETURN jsonb_build_object('status', 'ok', 'set_id', v_set, 'side', v_side);
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_match_time(p_match uuid, p_actor uuid, p_proposal uuid, p_action text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  m      matches;
  pr     match_time_proposals;
  v_side text;
BEGIN
  IF p_action NOT IN ('accept', 'decline') THEN
    RAISE EXCEPTION 'respond_match_time: unknown action';
  END IF;

  SELECT * INTO m FROM matches WHERE id = p_match FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'not_found'); END IF;

  v_side := match_actor_side(m, p_actor);
  IF v_side IS NULL THEN RETURN jsonb_build_object('status', 'not_participant'); END IF;
  IF v_side = 'member' THEN RETURN jsonb_build_object('status', 'not_captain'); END IF;
  IF m.status NOT IN ('scheduled', 'live') OR m.scheduled_at IS NULL THEN
    RETURN jsonb_build_object('status', 'not_schedulable');
  END IF;
  IF m.agreed_at IS NOT NULL AND now() >= m.agreed_at - interval '15 minutes' THEN
    RETURN jsonb_build_object('status', 'locked');
  END IF;

  PERFORM expire_match_time_proposals(p_match);
  SELECT * INTO pr FROM match_time_proposals WHERE id = p_proposal AND match_id = p_match;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'not_found'); END IF;
  IF pr.status = 'expired' THEN RETURN jsonb_build_object('status', 'expired'); END IF;
  IF pr.status <> 'pending' THEN RETURN jsonb_build_object('status', 'not_pending'); END IF;
  IF pr.proposer_side = v_side THEN RETURN jsonb_build_object('status', 'own_proposal'); END IF;

  IF p_action = 'decline' THEN
    UPDATE match_time_proposals SET status = 'declined', responded_at = now()
     WHERE match_id = p_match AND set_id = pr.set_id AND status = 'pending';
    RETURN jsonb_build_object('status', 'ok', 'proposed_by', pr.proposed_by);
  END IF;

  -- The match day may have been moved since the slot was offered.
  IF pr.slot_at < m.scheduled_at OR pr.slot_at >= match_window_end(m) THEN
    RETURN jsonb_build_object('status', 'expired');
  END IF;

  UPDATE match_time_proposals SET status = 'accepted', responded_at = now() WHERE id = pr.id;
  UPDATE match_time_proposals SET status = 'superseded'
   WHERE match_id = p_match AND status = 'pending';
  UPDATE matches SET agreed_at = pr.slot_at, agreed_proposal_id = pr.id WHERE id = p_match;

  RETURN jsonb_build_object('status', 'ok', 'proposed_by', pr.proposed_by, 'agreed_at', pr.slot_at);
END;
$$;

CREATE OR REPLACE FUNCTION public.withdraw_match_times(p_match uuid, p_actor uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  m      matches;
  v_side text;
  n      integer;
BEGIN
  SELECT * INTO m FROM matches WHERE id = p_match FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'not_found'); END IF;

  v_side := match_actor_side(m, p_actor);
  IF v_side IS NULL THEN RETURN jsonb_build_object('status', 'not_participant'); END IF;
  IF v_side = 'member' THEN RETURN jsonb_build_object('status', 'not_captain'); END IF;

  PERFORM expire_match_time_proposals(p_match);
  UPDATE match_time_proposals SET status = 'withdrawn', responded_at = now()
   WHERE match_id = p_match AND proposer_side = v_side AND status = 'pending';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN RETURN jsonb_build_object('status', 'not_pending'); END IF;
  RETURN jsonb_build_object('status', 'ok');
END;
$$;

-- Staff may set a time at any point (players who agreed on WhatsApp). Clearing is
-- refused once the check-in window has opened, so a check-in already made is not
-- silently re-judged against no time at all.
CREATE OR REPLACE FUNCTION public.staff_set_agreed_at(p_match uuid, p_actor uuid, p_at timestamptz, p_note text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  m      matches;
  v_note text := btrim(coalesce(p_note, ''));
BEGIN
  IF NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = p_actor AND role IN ('admin', 'moderator')) THEN
    RETURN jsonb_build_object('status', 'not_staff');
  END IF;
  IF v_note = '' THEN RETURN jsonb_build_object('status', 'note_required'); END IF;

  SELECT * INTO m FROM matches WHERE id = p_match FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'not_found'); END IF;
  IF m.status NOT IN ('scheduled', 'live') THEN RETURN jsonb_build_object('status', 'not_schedulable'); END IF;
  IF p_at IS NULL AND m.agreed_at IS NOT NULL AND now() >= m.agreed_at - interval '15 minutes' THEN
    RETURN jsonb_build_object('status', 'locked');
  END IF;

  UPDATE match_time_proposals SET status = 'superseded' WHERE match_id = p_match AND status = 'pending';
  UPDATE matches SET agreed_at = p_at, agreed_proposal_id = NULL WHERE id = p_match;
  INSERT INTO match_agreed_time_log (match_id, actor_id, agreed_at, note)
  VALUES (p_match, p_actor, p_at, left(v_note, 500));

  RETURN jsonb_build_object('status', 'ok');
END;
$$;

-- An admin moving the match day must not leave a kick-off from the old day behind.
CREATE OR REPLACE FUNCTION public.drop_stale_agreed_time()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.scheduled_at IS NOT DISTINCT FROM OLD.scheduled_at THEN RETURN NEW; END IF;
  UPDATE match_time_proposals SET status = 'superseded' WHERE match_id = NEW.id AND status = 'pending';
  IF NEW.agreed_at IS NOT NULL
     AND (NEW.scheduled_at IS NULL OR NEW.agreed_at < NEW.scheduled_at OR NEW.agreed_at >= match_window_end(NEW)) THEN
    NEW.agreed_at := NULL;
    NEW.agreed_proposal_id := NULL;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER matches_drop_stale_agreed_time
  BEFORE UPDATE OF scheduled_at ON public.matches
  FOR EACH ROW EXECUTE FUNCTION public.drop_stale_agreed_time();

REVOKE ALL ON FUNCTION public.match_actor_side(public.matches, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.expire_match_time_proposals(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.match_window_end(public.matches) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.drop_stale_agreed_time() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.propose_match_times(uuid, uuid, timestamptz[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.respond_match_time(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.withdraw_match_times(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.staff_set_agreed_at(uuid, uuid, timestamptz, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.propose_match_times(uuid, uuid, timestamptz[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.respond_match_time(uuid, uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.withdraw_match_times(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.staff_set_agreed_at(uuid, uuid, timestamptz, text) TO service_role;

-- Bell types for the two new notifications (hand-maintained CHECK, see
-- lib/notifications/type-check-sync.test.ts).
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
    'match_time_proposed','match_time_agreed'
  ]::text[]));

NOTIFY pgrst, 'reload schema';
