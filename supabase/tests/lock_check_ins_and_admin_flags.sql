-- STAGING ONLY, one statement. Run after the migration. Expected output: ALL_PASSED_ROLLBACK.
do $$
declare
  zero uuid := '00000000-0000-0000-0000-000000000000';
  run text := substr(gen_random_uuid()::text, 1, 6);
  p uuid[] := array(select gen_random_uuid() from generate_series(1, 3)); -- 1 player, 2 moderator, 3 admin
  game uuid; cup uuid := gen_random_uuid(); m uuid := gen_random_uuid();
  n int; blocked boolean; flag int;
begin
  select id into game from public.games limit 1;
  for i in 1..3 loop
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
    values (p[i], zero, 'authenticated', 'authenticated', 'zzqa_lk' || i || '_' || run || '@example.invalid',
            jsonb_build_object('username', 'zzqa_lk' || i || '_' || run));
  end loop;
  insert into public.user_roles (user_id, role) values (p[2], 'moderator'), (p[3], 'admin');
  insert into public.tournaments (id, game_id, title, slug, status, max_players)
  values (cup, game, 'zzqa lk', 'zzqa-lk-' || run, 'active', 8);
  insert into public.matches (id, tournament_id, round, player_a_id, player_b_id, scheduled_at)
  values (m, cup, 'final', p[1], p[3], now());

  if has_table_privilege('authenticated', 'public.match_check_ins', 'insert')
     or has_table_privilege('anon', 'public.match_check_ins', 'insert')
     or has_table_privilege('authenticated', 'public.match_check_ins', 'update')
     or has_table_privilege('authenticated', 'public.match_check_ins', 'delete') then
    raise exception 'check-ins still writable by clients';
  end if;
  if not has_table_privilege('authenticated', 'public.match_check_ins', 'select') then raise exception 'check-ins must stay readable'; end if;

  -- a player cannot insert their own check-in
  perform set_config('request.jwt.claims', json_build_object('sub', p[1], 'role', 'authenticated')::text, true);
  set local role authenticated;
  blocked := false;
  begin
    insert into public.match_check_ins (match_id, player_id) values (m, p[1]);
  exception when insufficient_privilege then blocked := true; end;
  reset role;
  if not blocked then raise exception 'player inserted a check-in'; end if;
  insert into public.match_check_ins (match_id, player_id) values (m, p[1]); -- server (no signed-in user) still can

  -- moderator cannot flip either flag, admin can
  foreach flag in array array[1, 2] loop
    perform set_config('request.jwt.claims', json_build_object('sub', p[2], 'role', 'authenticated')::text, true);
    set local role authenticated;
    blocked := false;
    begin
      if flag = 1 then update public.tournaments set requires_confirmation = true where id = cup;
      else update public.tournaments set use_agreed_time = true where id = cup; end if;
    exception when insufficient_privilege then blocked := true; end;
    reset role;
    if not blocked then raise exception 'moderator changed flag %', flag; end if;
  end loop;
  -- a moderator's ordinary edit still works
  perform set_config('request.jwt.claims', json_build_object('sub', p[2], 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.tournaments set max_players = 12 where id = cup;
  reset role;
  if (select max_players from public.tournaments where id = cup) <> 12 then raise exception 'moderator edit lost'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', p[3], 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.tournaments set requires_confirmation = true, use_agreed_time = true where id = cup;
  reset role;
  if not (select requires_confirmation and use_agreed_time from public.tournaments where id = cup) then raise exception 'admin could not set flags'; end if;

  raise exception 'ALL_PASSED_ROLLBACK';
end $$;
