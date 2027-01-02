-- STAGING ONLY, one statement. Expected output: ALL_PASSED_ROLLBACK.
do $$
declare
  zero uuid := '00000000-0000-0000-0000-000000000000';
  run text := substr(gen_random_uuid()::text, 1, 6);
  -- p1 v p2 solo; p3 outsider; p4 captain of squad A, p5 member of squad A, p6 captain of squad B; p7 staff
  p uuid[] := array(select gen_random_uuid() from generate_series(1, 7));
  game uuid;
  cup uuid := gen_random_uuid();
  m uuid := gen_random_uuid(); tm uuid := gen_random_uuid(); bye uuid := gen_random_uuid(); undated uuid := gen_random_uuid();
  sa uuid := gen_random_uuid(); sb uuid := gen_random_uuid();
  r jsonb; first_id uuid; second_id uuid; old_id uuid; n int; t text; role_name text;
  s1 timestamptz := now() + interval '2 hours';
  s2 timestamptz := now() + interval '3 hours';
begin
  select id into game from public.games limit 1;
  for i in 1..7 loop
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
    values (p[i], zero, 'authenticated', 'authenticated', 'zzqa_fs' || i || '_' || run || '@example.invalid',
            jsonb_build_object('username', 'zzqa_fs' || i || '_' || run));
  end loop;
  insert into public.user_roles (user_id, role) values (p[7], 'moderator');

  insert into public.tournaments (id, game_id, title, slug, status, max_players, round_gap_days)
  values (cup, game, 'zzqa fs', 'zzqa-fs-' || run, 'active', 8, 3);
  if (select use_agreed_time from public.tournaments where id = cup) then raise exception 'use_agreed_time must default to false'; end if;

  insert into public.matches (id, tournament_id, round, player_a_id, player_b_id, scheduled_at, is_full_day)
  values (m, cup, 'final', p[1], p[2], now() - interval '1 hour', true);
  insert into public.matches (id, tournament_id, round, player_a_id, scheduled_at, status)
  values (bye, cup, 'semi_final', p[1], now(), 'bye');
  insert into public.matches (id, tournament_id, round, player_a_id, player_b_id)
  values (undated, cup, 'quarter_final', p[1], p[2]);
  insert into public.squads (id, tournament_id, name, captain_id, invite_code)
  values (sa, cup, 'zzqa A', p[4], 'zzA' || run), (sb, cup, 'zzqa B', p[6], 'zzB' || run);
  insert into public.squad_members (squad_id, tournament_id, player_id, role)
  values (sa, cup, p[4], 'captain'), (sa, cup, p[5], 'member'), (sb, cup, p[6], 'captain')
  on conflict do nothing;
  insert into public.matches (id, tournament_id, round, team_a_id, team_b_id, scheduled_at)
  values (tm, cup, 'final', sa, sb, now() - interval '1 hour');

  -- who may propose
  r := public.propose_match_times(m, p[3], array[s1]);
  if r->>'status' <> 'not_participant' then raise exception 'outsider propose: %', r; end if;
  r := public.respond_match_time(m, p[3], gen_random_uuid(), 'accept');
  if r->>'status' <> 'not_participant' then raise exception 'outsider respond: %', r; end if;
  r := public.propose_match_times(tm, p[5], array[s1]);
  if r->>'status' <> 'not_captain' then raise exception 'squad member propose: %', r; end if;
  r := public.propose_match_times(tm, p[4], array[s1]);
  if r->>'status' <> 'ok' then raise exception 'captain propose: %', r; end if;
  r := public.propose_match_times(bye, p[1], array[s1]);
  if r->>'status' <> 'not_schedulable' then raise exception 'bye: %', r; end if;
  r := public.propose_match_times(undated, p[1], array[s1]);
  if r->>'status' <> 'not_schedulable' then raise exception 'undated: %', r; end if;

  -- slot rules
  foreach t in array array['none', 'four', 'dupe', 'soon', 'late'] loop
    r := public.propose_match_times(m, p[1], case t
      when 'none' then array[]::timestamptz[]
      when 'four' then array[s1, s2, s1 + interval '2 hours', s1 + interval '3 hours']
      when 'dupe' then array[s1, s1]
      when 'soon' then array[now() + interval '10 minutes']
      else array[now() + interval '10 days'] end);
    if r->>'status' <> 'bad_slots' then raise exception '% slots: %', t, r; end if;
  end loop;

  -- set 1 for side a, then superseded by set 2
  r := public.propose_match_times(m, p[1], array[s1, s2]);
  if r->>'status' <> 'ok' then raise exception 'propose 1: %', r; end if;
  select id into old_id from public.match_time_proposals where match_id = m and slot_at = s1;
  r := public.propose_match_times(m, p[1], array[s1, s2]);
  if r->>'status' <> 'ok' then raise exception 'propose 2: %', r; end if;
  select count(*) into n from public.match_time_proposals where match_id = m and status = 'pending';
  if n <> 2 then raise exception 'expected 2 pending, got %', n; end if;
  r := public.respond_match_time(m, p[2], old_id, 'accept');
  if r->>'status' <> 'not_pending' then raise exception 'accept superseded: %', r; end if;

  select id into first_id from public.match_time_proposals where match_id = m and status = 'pending' and slot_at = s1;
  select id into second_id from public.match_time_proposals where match_id = m and status = 'pending' and slot_at = s2;
  r := public.respond_match_time(m, p[1], first_id, 'accept');
  if r->>'status' <> 'own_proposal' then raise exception 'self accept: %', r; end if;

  -- double accept leaves exactly one agreed time
  r := public.respond_match_time(m, p[2], first_id, 'accept');
  if r->>'status' <> 'ok' then raise exception 'accept: %', r; end if;
  r := public.respond_match_time(m, p[2], second_id, 'accept');
  if r->>'status' <> 'not_pending' then raise exception 'second accept: %', r; end if;
  if (select agreed_at from public.matches where id = m) is distinct from s1 then raise exception 'agreed_at wrong'; end if;
  if (select agreed_proposal_id from public.matches where id = m) is distinct from first_id then raise exception 'agreed_proposal_id wrong'; end if;
  select count(*) into n from public.match_time_proposals where match_id = m and status = 'accepted';
  if n <> 1 then raise exception 'accepted rows %', n; end if;

  -- decline by side b, then withdraw own set
  r := public.propose_match_times(m, p[2], array[s2]);
  if r->>'status' <> 'ok' then raise exception 're-propose before window: %', r; end if;
  select id into second_id from public.match_time_proposals where match_id = m and status = 'pending';
  r := public.respond_match_time(m, p[1], second_id, 'decline');
  if r->>'status' <> 'ok' then raise exception 'decline: %', r; end if;
  if (select agreed_at from public.matches where id = m) is distinct from s1 then raise exception 'decline changed agreed_at'; end if;
  r := public.withdraw_match_times(m, p[2]);
  if r->>'status' <> 'not_pending' then raise exception 'withdraw nothing: %', r; end if;
  r := public.propose_match_times(m, p[2], array[s2]);
  r := public.withdraw_match_times(m, p[1]);
  if r->>'status' <> 'not_pending' then raise exception 'withdraw the other side''s set: %', r; end if;
  r := public.withdraw_match_times(m, p[2]);
  if r->>'status' <> 'ok' then raise exception 'withdraw: %', r; end if;

  -- 4th set from one side is rejected (a has used 2, b has used 2)
  r := public.propose_match_times(m, p[1], array[s2]);
  if r->>'status' <> 'ok' then raise exception 'a set 3: %', r; end if;
  r := public.propose_match_times(m, p[1], array[s2]);
  if r->>'status' <> 'limit_reached' then raise exception 'a set 4: %', r; end if;

  -- expiry by age
  r := public.propose_match_times(m, p[2], array[s2]);
  select id into second_id from public.match_time_proposals where match_id = m and status = 'pending';
  update public.match_time_proposals set created_at = now() - interval '25 hours' where id = second_id;
  r := public.respond_match_time(m, p[1], second_id, 'accept');
  if r->>'status' <> 'expired' then raise exception 'accept expired: %', r; end if;
  if (select status from public.match_time_proposals where id = second_id) <> 'expired' then raise exception 'not marked expired'; end if;

  -- locked once the check-in window is open
  update public.matches set agreed_at = now() + interval '10 minutes' where id = m;
  r := public.propose_match_times(m, p[2], array[s2]);
  if r->>'status' <> 'locked' then raise exception 'propose when locked: %', r; end if;
  r := public.staff_set_agreed_at(m, p[7], null, 'clear');
  if r->>'status' <> 'locked' then raise exception 'clear after window opened: %', r; end if;

  -- staff control
  r := public.staff_set_agreed_at(m, p[1], s2, 'me');
  if r->>'status' <> 'not_staff' then raise exception 'player as staff: %', r; end if;
  r := public.staff_set_agreed_at(m, p[7], s2, '  ');
  if r->>'status' <> 'note_required' then raise exception 'blank note: %', r; end if;
  r := public.staff_set_agreed_at(m, p[7], s2, 'agreed on WhatsApp');
  if r->>'status' <> 'ok' then raise exception 'staff set: %', r; end if;
  if (select agreed_at from public.matches where id = m) is distinct from s2 then raise exception 'staff agreed_at'; end if;
  r := public.staff_set_agreed_at(m, p[7], null, 'they cannot make it');
  if r->>'status' <> 'ok' then raise exception 'staff clear: %', r; end if;
  if (select agreed_at from public.matches where id = m) is not null then raise exception 'not cleared'; end if;
  select count(*) into n from public.match_agreed_time_log where match_id = m;
  if n <> 2 then raise exception 'log rows %', n; end if;

  -- moving the match day drops an agreed time that no longer fits
  update public.matches set agreed_at = s1 where id = m;
  update public.matches set scheduled_at = scheduled_at where id = m;
  if (select agreed_at from public.matches where id = m) is null then raise exception 'unchanged day cleared agreed_at'; end if;
  update public.matches set scheduled_at = now() + interval '20 days' where id = m;
  if (select agreed_at from public.matches where id = m) is not null then raise exception 'moved day kept agreed_at'; end if;
  select count(*) into n from public.match_time_proposals where match_id = m and status = 'pending';
  if n <> 0 then raise exception 'moved day kept pending proposals'; end if;

  -- reports: one open report per reporter per match
  insert into public.match_reports (match_id, reporter_id, reported_id, reason_code) values (m, p[1], p[2], 'spam');
  begin
    insert into public.match_reports (match_id, reporter_id, reported_id, reason_code) values (m, p[1], p[2], 'other');
    raise exception 'second open report allowed';
  exception when unique_violation then null; end;
  update public.match_reports set resolved_at = now(), resolved_by = p[7] where match_id = m;
  insert into public.match_reports (match_id, reporter_id, reported_id, reason_code) values (m, p[1], p[2], 'other');
  begin
    insert into public.match_reports (match_id, reporter_id, reported_id, reason_code) values (m, p[2], p[1], 'rude');
    raise exception 'bad reason allowed';
  exception when check_violation then null; end;

  -- new bell types are accepted
  insert into public.player_notifications (player_id, type, title, body)
  values (p[1], 'match_time_proposed', 't', 'b'), (p[1], 'match_time_agreed', 't', 'b');

  -- grants: no writes for clients, no function execution for clients
  foreach role_name in array array['anon', 'authenticated'] loop
    foreach t in array array['match_time_proposals', 'match_reports', 'match_agreed_time_log'] loop
      if has_table_privilege(role_name, 'public.' || t, 'INSERT')
         or has_table_privilege(role_name, 'public.' || t, 'UPDATE')
         or has_table_privilege(role_name, 'public.' || t, 'DELETE') then
        raise exception '% can write %', role_name, t;
      end if;
    end loop;
    foreach t in array array[
      'public.propose_match_times(uuid, uuid, timestamptz[])',
      'public.respond_match_time(uuid, uuid, uuid, text)',
      'public.withdraw_match_times(uuid, uuid)',
      'public.staff_set_agreed_at(uuid, uuid, timestamptz, text)'] loop
      if has_function_privilege(role_name, t, 'EXECUTE') then raise exception '% can execute %', role_name, t; end if;
    end loop;
  end loop;
  if has_table_privilege('anon', 'public.match_time_proposals', 'SELECT') then raise exception 'anon can read proposals'; end if;

  -- RLS reads
  for i in 1..7 loop
    perform set_config('request.jwt.claims', json_build_object('sub', p[i], 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.match_time_proposals where match_id = m;
    if i in (1, 2, 7) and n = 0 then reset role; raise exception 'p% cannot read solo proposals', i; end if;
    if i in (3, 4, 5, 6) and n <> 0 then reset role; raise exception 'p% reads solo proposals', i; end if;
    select count(*) into n from public.match_time_proposals where match_id = tm;
    if i in (4, 5, 6, 7) and n = 0 then reset role; raise exception 'p% cannot read squad proposals', i; end if;
    if i in (1, 2, 3) and n <> 0 then reset role; raise exception 'p% reads squad proposals', i; end if;
    select count(*) into n from public.match_reports where match_id = m;
    if i = 7 and n = 0 then reset role; raise exception 'staff cannot read reports'; end if;
    if i < 7 and n <> 0 then reset role; raise exception 'p% reads reports', i; end if;
    reset role;
  end loop;

  raise exception 'ALL_PASSED_ROLLBACK';
end $$;
