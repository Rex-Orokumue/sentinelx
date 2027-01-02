-- STAGING ONLY, one statement. Expected output: ALL_PASSED_ROLLBACK.
do $$
declare
  zero uuid := '00000000-0000-0000-0000-000000000000';
  run text := substr(gen_random_uuid()::text, 1, 6);
  u_player uuid := gen_random_uuid();
  u_mod uuid := gen_random_uuid();
  cup uuid := gen_random_uuid();
  ref uuid := gen_random_uuid();
  game uuid;
  n int; bal int; t text; u uuid;
  tables text[] := array['tournament_templates', 'tournament_promo_steps', 'platform_settings'];
begin
  select id into game from public.games limit 1;
  foreach u in array array[u_player, u_mod] loop
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, email_confirmed_at)
    values (u, zero, 'authenticated', 'authenticated', 'zzqa_as' || substr(u::text, 1, 6) || '@example.invalid',
            jsonb_build_object('username', 'zzqa_as' || substr(u::text, 1, 8)), now(), now());
  end loop;
  insert into public.user_roles (user_id, role) values (u_mod, 'moderator');
  insert into public.tournaments (id, game_id, title, slug, status) values (cup, game, 'zzqa as', 'zzqa-as-' || run, 'draft');

  if (select sponsor_amount from public.tournaments where id = cup) is distinct from 0 then raise exception 'sponsor_amount default'; end if;
  begin
    update public.tournaments set sponsor_amount = -1 where id = cup;
    raise exception 'negative sponsor_amount accepted';
  exception when check_violation then null; end;

  insert into public.tournament_templates (name, game_id, config) values ('zzqa', game, '{}');
  insert into public.tournament_promo_steps (tournament_id, step_key, due_at) values (cup, 'reminder', now());
  insert into public.platform_settings (key, value) values ('zzqa_key', '"x"');
  begin
    insert into public.tournament_promo_steps (tournament_id, step_key, due_at) values (cup, 'reminder', now());
    raise exception 'duplicate promo step accepted';
  exception when unique_violation then null; end;

  foreach t in array tables loop
    if not (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass) then raise exception 'RLS off on %', t; end if;
    if has_table_privilege('anon', 'public.' || t, 'select, insert, update, delete, truncate') then raise exception 'anon can touch %', t; end if;
    if has_table_privilege('authenticated', 'public.' || t, 'insert, update, delete, truncate') then raise exception 'authenticated can write %', t; end if;
    if not has_table_privilege('service_role', 'public.' || t, 'insert') then raise exception 'service_role cannot write %', t; end if;
  end loop;

  -- a signed-in player sees nothing; a moderator can read
  perform set_config('request.jwt.claims', json_build_object('sub', u_player, 'role', 'authenticated')::text, true);
  set local role authenticated;
  foreach t in array tables loop
    execute format('select count(*) from public.%I', t) into n;
    if n <> 0 then raise exception 'player reads %', t; end if;
  end loop;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', u_mod, 'role', 'authenticated')::text, true);
  set local role authenticated;
  foreach t in array tables loop
    execute format('select count(*) from public.%I', t) into n;
    if n = 0 then raise exception 'staff cannot read %', t; end if;
  end loop;
  begin
    insert into public.platform_settings (key, value) values ('zzqa_k2', '"x"');
    raise exception 'staff wrote settings directly';
  exception when insufficient_privilege then null; end;
  reset role;

  -- the make-good can be credited once per withdrawal
  perform public.coin_apply(u_player, 200, 'payout_make_good', ref, 'zzqa', true);
  begin
    perform public.coin_apply(u_player, 200, 'payout_make_good', ref, 'zzqa', true);
    raise exception 'make-good credited twice';
  exception when unique_violation then null; end;
  select balance into bal from public.sx_coins where player_id = u_player;
  if bal <> 200 then raise exception 'balance %', bal; end if;
  -- other sources may still repeat a reference
  perform public.coin_apply(u_player, 1, 'admin_grant', ref, 'zzqa', true);
  perform public.coin_apply(u_player, 1, 'admin_grant', ref, 'zzqa', true);

  if not exists (select 1 from public.cron_heartbeats where job = 'payout-watch') then raise exception 'heartbeat row missing'; end if;

  raise exception 'ALL_PASSED_ROLLBACK';
end $$;
