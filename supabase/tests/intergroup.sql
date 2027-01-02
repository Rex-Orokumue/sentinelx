-- Assertions for the intergroup league migration.
-- Run against STAGING only (never production), as ONE statement (Supabase SQL runner / MCP execute_sql).
-- Everything is inside one DO block that ends by raising, so nothing persists.
-- EXPECTED RESULT: an error whose message is exactly  ALL_PASSED_ROLLBACK
-- Any other message is a failed assertion and names the assertion.
do $$
declare
  zero uuid := '00000000-0000-0000-0000-000000000000';
  plr uuid := gen_random_uuid();
  g uuid;
  t uuid;
  r uuid;
  f text;
  s text;
  who text;
  n int;
begin
  select id into g from public.games order by created_at limit 1;
  assert g is not null, 'need a game row';

  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  values (plr, zero, 'authenticated', 'authenticated', 'zzqa_ig_' || substr(plr::text, 1, 8) || '@example.invalid',
          jsonb_build_object('username', 'zzqa_ig_' || substr(plr::text, 1, 8)));

  insert into public.tournaments (title, slug, game_id)
  values ('zzqa intergroup', 'zzqa-ig-' || substr(plr::text, 1, 8), g)
  returning id into t;

  insert into public.tournament_registrations (tournament_id, player_id)
  values (t, plr)
  returning id into r;

  -- ---------- format ----------
  foreach f in array array['group_knockout', 'round_robin', 'intergroup'] loop
    update public.tournaments set format = f where id = t;
  end loop;
  begin
    update public.tournaments set format = 'other' where id = t;
    raise exception 'format other must be rejected';
  exception when check_violation then null;
  end;

  -- ---------- side ----------
  assert (select side from public.tournament_registrations where id = r) is null, 'side must default to null';
  foreach s in array array['a', 'b', null] loop
    update public.tournament_registrations set side = s where id = r;
  end loop;
  begin
    update public.tournament_registrations set side = 'c' where id = r;
    raise exception 'side c must be rejected';
  exception when check_violation then null;
  end;

  -- ---------- side names ----------
  update public.tournaments set side_a_name = repeat('x', 40), side_b_name = null where id = t;
  begin
    update public.tournaments set side_a_name = repeat('x', 41) where id = t;
    raise exception 'a 41 character side name must be rejected';
  exception when check_violation then null;
  end;
  begin
    update public.tournaments set side_b_name = repeat('x', 41) where id = t;
    raise exception 'a 41 character side name must be rejected';
  exception when check_violation then null;
  end;

  -- ---------- players cannot write side ----------
  perform set_config('request.jwt.claim.sub', plr::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', plr::text)::text, true);
  foreach who in array array['anon', 'authenticated'] loop
    execute format('set local role %I', who);
    begin
      update public.tournament_registrations set side = 'a' where id = r;
      raise exception '% must not be able to update side', who;
    exception when insufficient_privilege then null;
    end;
    reset role;
  end loop;
  assert (select side from public.tournament_registrations where id = r) is null, 'side must be unchanged';

  -- ---------- who can read ----------
  -- Side names are public; an entrant's side is visible only to that player and
  -- staff (the existing registrations RLS), so public pages read it server-side.
  update public.tournament_registrations set side = 'b' where id = r;
  update public.tournaments set side_a_name = 'Alpha', side_b_name = 'Beta' where id = t;
  foreach who in array array['anon', 'authenticated'] loop
    -- a signed-in stranger, not the entrant
    perform set_config('request.jwt.claim.sub', case who when 'anon' then '' else gen_random_uuid()::text end, true);
    perform set_config('request.jwt.claims',
      case who when 'anon' then '' else jsonb_build_object('sub', current_setting('request.jwt.claim.sub'))::text end, true);
    execute format('set local role %I', who);
    assert (select side_a_name || '/' || side_b_name from public.tournaments where id = t) = 'Alpha/Beta',
      who || ' must be able to read the side names';
    select count(*) into n from public.tournament_registrations where id = r and side is not null;
    assert n = 0, who || ' must not be able to read another player''s side';
    reset role;
  end loop;

  raise exception 'ALL_PASSED_ROLLBACK';
end $$;
