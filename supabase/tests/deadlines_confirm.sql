-- STAGING ONLY, one statement. Expected output: ALL_PASSED_ROLLBACK.
do $$
declare
  zero uuid := '00000000-0000-0000-0000-000000000000';
  run text := substr(gen_random_uuid()::text, 1, 6);
  -- p1 paid by paystack with coins, p2 free-waitlist owner, p3 outsider, p4 waitlisted, p5 waitlisted later, p6 staff, p7 unpaid record
  p uuid[] := array(select gen_random_uuid() from generate_series(1, 7));
  game uuid;
  paid uuid := gen_random_uuid(); free uuid := gen_random_uuid();
  r1 uuid := gen_random_uuid(); r7 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid();
  w4 uuid := gen_random_uuid(); w5 uuid := gen_random_uuid();
  m uuid := gen_random_uuid();
  r jsonb; n int; t text; bal_before int; coins_before int; role_name text;
begin
  select id into game from public.games limit 1;
  for i in 1..7 loop
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
    values (p[i], zero, 'authenticated', 'authenticated', 'zzqa_dl' || i || '_' || run || '@example.invalid',
            jsonb_build_object('username', 'zzqa_dl' || i || '_' || run));
  end loop;
  insert into public.user_roles (user_id, role) values (p[6], 'moderator');

  insert into public.tournaments (id, game_id, title, slug, status, max_players, registration_fee, round_gap_days, entry_unit)
  values (paid, game, 'zzqa dl paid', 'zzqa-dl-p-' || run, 'registration_open', 8, 500, 3, 'solo'),
         (free, game, 'zzqa dl free', 'zzqa-dl-f-' || run, 'registration_open', 1, 0, 1, 'solo');
  if (select requires_confirmation from public.tournaments where id = paid) then raise exception 'requires_confirmation must default false'; end if;

  insert into public.tournament_registrations (id, tournament_id, player_id, payment_status, status, paystack_reference, coins_used, coin_discount_naira, fee_waived)
  values (r1, paid, p[1], 'paid', 'active', 'zz-' || run, 500, 250, false),
         (r7, paid, p[7], 'paid', 'active', null, 0, 0, false);

  -- the fee is fixed when paid: raising it later changes no refund
  if (select fee_paid_naira from public.tournament_registrations where id = r1) <> 250 then raise exception 'fee not recorded'; end if;
  update public.tournaments set registration_fee = 1000 where id = paid;

  -- who may confirm
  r := public.confirm_registration(r1, p[3]);
  if r->>'status' <> 'not_owner' then raise exception 'outsider confirm: %', r; end if;
  r := public.confirm_registration(r1, p[1]);
  if r->>'status' <> 'ok' then raise exception 'owner confirm: %', r; end if;
  r := public.confirm_registration(r1, p[1]);
  if r->>'status' <> 'already' then raise exception 'repeat confirm: %', r; end if;
  r := public.release_unconfirmed_registration(r1);
  if r->>'status' <> 'confirmed' then raise exception 'release of confirmed: %', r; end if;
  update public.tournament_registrations set confirmed_at = null where id = r1;

  -- release refunds exactly once
  select coalesce((select balance from public.wallets where player_id = p[1]), 0) into bal_before;
  select coalesce((select balance from public.sx_coins where player_id = p[1]), 0) into coins_before;
  r := public.release_unconfirmed_registration(r1);
  if r->>'status' <> 'released' or (r->>'naira')::int <> 250 or (r->>'coins')::int <> 500 then raise exception 'release: %', r; end if;
  r := public.release_unconfirmed_registration(r1);
  if r->>'status' <> 'not_releasable' then raise exception 'second release: %', r; end if;
  if (select balance from public.wallets where player_id = p[1]) <> bal_before + 250 then raise exception 'wallet credited wrongly'; end if;
  if (select balance from public.sx_coins where player_id = p[1]) <> coins_before + 500 then raise exception 'coins returned wrongly'; end if;
  select count(*) into n from public.wallet_transactions where reference_id = r1 and note = 'confirm_release:' || r1 and category = 'refund';
  if n <> 1 then raise exception 'ledger rows: %', n; end if;
  select status || '/' || payment_status || '/' || release_reason into t from public.tournament_registrations where id = r1;
  if t <> 'removed/refunded/unconfirmed' then raise exception 'row after release: %', t; end if;

  -- invitation entries and drawn points-race fields are never released
  insert into public.tournament_registrations (tournament_id, player_id, payment_status, status, paystack_reference)
  values (paid, p[3], 'paid', 'active', 'zzi-' || run);
  update public.tournaments set invitation_only = true where id = paid;
  r := public.release_unconfirmed_registration((select id from public.tournament_registrations where tournament_id = paid and player_id = p[3]));
  if r->>'status' <> 'invitation_entry' then raise exception 'invitation release: %', r; end if;
  update public.tournaments set invitation_only = false where id = paid;
  insert into public.tournament_entrants (tournament_id, kind, player_id, display_name) values (paid, 'solo', p[3], 'zz');
  r := public.release_unconfirmed_registration((select id from public.tournament_registrations where tournament_id = paid and player_id = p[3]));
  if r->>'status' <> 'fixtures_exist' then raise exception 'entrant release: %', r; end if;
  delete from public.tournament_entrants where tournament_id = paid;

  -- money with no record is never guessed at
  update public.tournament_registrations set paystack_reference = 'zzold-' || run where id = r7;
  r := public.release_unconfirmed_registration(r7);
  if r->>'status' <> 'needs_admin' then raise exception 'unrecorded payment: %', r; end if;

  -- waitlist: free cup with one spot
  insert into public.tournament_registrations (id, tournament_id, player_id, payment_status, status, registered_at)
  values (r2, free, p[2], 'paid', 'active', now() - interval '3 days'),
         (w5, free, p[5], 'pending', 'waitlisted', now() - interval '1 day'),
         (w4, free, p[4], 'pending', 'waitlisted', now() - interval '2 days');
  r := public.offer_waitlist_spot(free);
  if r->>'status' <> 'full' then raise exception 'offer while full: %', r; end if;
  r := public.offer_waitlist_spot(paid);
  if r->>'status' <> 'not_eligible' then raise exception 'offer on paid cup: %', r; end if;
  update public.tournament_registrations set status = 'removed' where id = r2;
  r := public.offer_waitlist_spot(free);
  if r->>'status' <> 'offered' or (r->>'registration_id')::uuid <> w4 then raise exception 'earliest first: %', r; end if;
  r := public.offer_waitlist_spot(free);
  if r->>'status' <> 'full' then raise exception 'held spot offered twice: %', r; end if;
  r := public.accept_waitlist_offer(w4, p[5]);
  if r->>'status' <> 'not_owner' then raise exception 'someone else accepts: %', r; end if;
  update public.tournament_registrations set offer_expires_at = now() - interval '1 minute' where id = w4;
  r := public.accept_waitlist_offer(w4, p[4]);
  if r->>'status' <> 'expired' then raise exception 'accept after expiry: %', r; end if;
  r := public.offer_waitlist_spot(free);
  if (r->>'registration_id')::uuid <> w5 then raise exception 'expired offer must pass on: %', r; end if;
  r := public.accept_waitlist_offer(w5, p[5]);
  if r->>'status' <> 'ok' then raise exception 'accept: %', r; end if;
  if (select confirmed_at from public.tournament_registrations where id = w5) is null then raise exception 'accepting must count as confirming'; end if;
  r := public.accept_waitlist_offer(w5, p[5]);
  if r->>'status' <> 'already' then raise exception 'repeat accept: %', r; end if;

  -- deadline columns and triggers
  insert into public.matches (id, tournament_id, round, player_a_id, player_b_id, scheduled_at, play_by)
  values (m, paid, 'final', p[1], p[2], now(), now() + interval '3 days');
  update public.matches set walkover_proposed_side = 'a', walkover_proposed_reason = 'sole_check_in', walkover_proposed_at = now() where id = m;
  update public.matches set scheduled_at = scheduled_at + interval '1 day' where id = m;
  if (select play_by - scheduled_at from public.matches where id = m) <> interval '2 days' + interval '1 day'
    then raise exception 'play_by must move with the date'; end if;
  if (select walkover_proposed_at from public.matches where id = m) is not null then raise exception 'moved match keeps its proposal'; end if;
  update public.matches set walkover_proposed_side = 'a', walkover_proposed_at = now() where id = m;
  insert into public.match_results (match_id, submitted_by, score_a, score_b) values (m, p[1], 1, 0);
  if (select walkover_proposed_at from public.matches where id = m) is not null then raise exception 'result keeps the proposal'; end if;

  -- moving a match earlier drops an agreed time that no longer fits
  delete from public.match_results where match_id = m;
  update public.matches set scheduled_at = now() + interval '10 days', play_by = now() + interval '13 days' where id = m;
  update public.matches set agreed_at = now() + interval '12 days' where id = m;
  update public.matches set scheduled_at = now() + interval '1 day' where id = m;
  if (select agreed_at from public.matches where id = m) is not null then raise exception 'stale agreed time kept'; end if;
  insert into public.match_results (match_id, submitted_by, score_a, score_b) values (m, p[1], 1, 0);

  -- new fixtures get a deadline only when the cup dates its rounds automatically
  update public.tournaments set round_start_date = current_date where id = paid;
  insert into public.matches (id, tournament_id, round, player_a_id, player_b_id, scheduled_at)
  values (gen_random_uuid(), paid, 'semi_final', p[1], p[2], now()), (gen_random_uuid(), free, 'semi_final', p[1], p[2], now());
  select count(*) into n from public.matches where tournament_id = paid and round = 'semi_final' and play_by = scheduled_at + interval '3 days';
  if n <> 1 then raise exception 'play_by not set on a new fixture'; end if;
  select count(*) into n from public.matches where tournament_id = free and round = 'semi_final' and play_by is null;
  if n <> 1 then raise exception 'hand-scheduled cup got a deadline'; end if;

  -- reports: unique per reporter; read by sides and staff only; no client writes
  insert into public.match_noshow_reports (match_id, reporter_id, reported_side) values (m, p[1], 'b');
  begin
    insert into public.match_noshow_reports (match_id, reporter_id, reported_side) values (m, p[1], 'b');
    raise exception 'duplicate report allowed';
  exception when unique_violation then null;
  end;
  if has_table_privilege('anon', 'public.match_noshow_reports', 'select')
     or has_table_privilege('authenticated', 'public.match_noshow_reports', 'insert')
     or has_table_privilege('authenticated', 'public.match_noshow_reports', 'update')
     or has_table_privilege('authenticated', 'public.match_noshow_reports', 'delete')
    then raise exception 'noshow report grants'; end if;
  if has_table_privilege('authenticated', 'public.tournament_registrations', 'update') then raise exception 'registrations writable'; end if;
  foreach role_name in array array['anon', 'authenticated'] loop
    foreach t in array array['public.confirm_registration(uuid,uuid,text)', 'public.release_unconfirmed_registration(uuid,text)',
                             'public.offer_waitlist_spot(uuid)', 'public.accept_waitlist_offer(uuid,uuid)'] loop
      if has_function_privilege(role_name, t, 'execute') then raise exception '% can execute %', role_name, t; end if;
    end loop;
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', p[3], 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.match_noshow_reports where match_id = m;
  reset role;
  if n <> 0 then raise exception 'outsider reads reports'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', p[2], 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.match_noshow_reports where match_id = m;
  reset role;
  if n <> 1 then raise exception 'participant cannot read the report'; end if;

  raise exception 'ALL_PASSED_ROLLBACK';
end $$;
