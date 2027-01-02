-- STAGING ONLY, one statement. Expected output: ALL_PASSED_ROLLBACK.
-- Seeds into January 2001 so weekly rows hold only this data; all-time views are compared before and after.
do $$
declare
  zero uuid := '00000000-0000-0000-0000-000000000000';
  run text := substr(gen_random_uuid()::text, 1, 6);
  p uuid[] := array(select gen_random_uuid() from generate_series(1, 6));
  game uuid;
  c1 uuid := gen_random_uuid(); c2 uuid := gen_random_uuid(); c_up uuid := gen_random_uuid();
  c_off uuid := gen_random_uuid(); c_test uuid := gen_random_uuid();
  m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid(); mt uuid := gen_random_uuid();
  rep0 int; rep1 int; rep2 int; gap_old int; gap_new int;
  r record; n int; v text; role_name text;
  views text[] := array['v_real_tournaments','v_weekly_active_players','v_signup_funnel_weekly','v_cup_fill',
                        'v_repeat_play','v_payout_sla','v_cup_cadence','v_profile_completion_gap'];
begin
  select coalesce(sum(players) filter (where cups_entered = 0), 0),
         coalesce(sum(players) filter (where cups_entered = 1), 0),
         coalesce(sum(players) filter (where cups_entered = 2), 0)
    into rep0, rep1, rep2 from public.v_repeat_play;
  select dormant, recent into gap_old, gap_new from public.v_profile_completion_gap;
  select id into game from public.games limit 1;

  -- p1..p5 confirmed, p6 never confirmed. p3 signed in recently, p4 and p5 long ago.
  for i in 1..6 loop
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, email_confirmed_at, last_sign_in_at)
    values (p[i], zero, 'authenticated', 'authenticated', 'zzqa_mt' || i || '_' || run || '@example.invalid',
            jsonb_build_object('username', 'zzqa_mt' || i || '_' || run), timestamptz '2001-01-01 10:00+01',
            case when i < 6 then timestamptz '2001-01-01 11:00+01' end,
            case when i = 3 then now() when i < 6 then timestamptz '2001-02-01+01' end);
  end loop;
  update public.profiles set profile_completed_at = '2001-01-01 12:00+01' where id in (p[1], p[2]);

  insert into public.tournaments (id, game_id, title, slug, status, max_players, tournament_start) values
    (c1,    game, 'zzqa c1',  'zzqa-c1-'  || run, 'completed',         4, '2001-01-05 12:00+01'),
    (c2,    game, 'zzqa c2',  'zzqa-c2-'  || run, 'completed',         2, '2001-01-12 12:00+01'),
    (c_up,  game, 'zzqa up',  'zzqa-up-'  || run, 'registration_open', 8, '2099-01-01 12:00+01'),
    (c_off, game, 'zzqa off', 'zzqa-off-' || run, 'cancelled',         8, '2001-01-08 12:00+01');
  insert into public.tournaments (id, game_id, title, slug, status, max_players, tournament_start, is_test) values
    (c_test, game, 'zzqa test', 'zzqa-test-' || run, 'completed', 8, '2001-01-09 12:00+01', true);
  if (select is_test from public.tournaments where id = c1) then raise exception 'is_test must default to false'; end if;

  insert into public.tournament_registrations (tournament_id, player_id, payment_status, registered_at) values
    (c1, p[1], 'paid', '2001-01-02 10:00+01'), (c1, p[2], 'paid', '2001-01-02 10:00+01'),
    (c1, p[3], 'pending', '2001-01-02 10:00+01'),
    (c2, p[1], 'paid', '2001-01-09 10:00+01'), (c2, p[3], 'paid', '2001-01-09 10:00+01'),
    (c2, p[4], 'refunded', '2001-01-09 10:00+01'),
    (c_test, p[4], 'paid', '2001-01-02 10:00+01'), (c_test, p[5], 'paid', '2001-01-03 10:00+01');

  insert into public.matches (id, tournament_id, round, player_a_id, player_b_id) values
    (m1, c1, 'final', p[1], p[2]), (m2, c2, 'final', p[1], p[3]), (mt, c_test, 'final', p[4], p[5]);
  -- m2's check-in is Sunday 23:30 UTC, which is already Monday in Lagos.
  insert into public.match_check_ins (match_id, player_id, checked_in_at) values
    (m1, p[1], '2001-01-05 12:00+01'), (m2, p[3], '2001-01-07 23:30+00'), (mt, p[4], '2001-01-05 12:00+01');
  insert into public.match_results (match_id, submitted_by, score_a, score_b, created_at) values
    (m1, p[1], 1, 0, '2001-01-05 13:00+01'), (mt, p[5], 1, 0, '2001-01-05 13:00+01');

  insert into public.withdrawal_requests (player_id, amount, bank_name, account_number, account_name, status, requested_at, resolved_at)
  select p[1], 100, 'zzqa', '0000000000', 'zzqa', x.status, timestamptz '2001-01-02 10:00+01',
         timestamptz '2001-01-02 10:00+01' + make_interval(hours => x.hours)
  from (values ('paid', 2), ('paid', 10), ('rejected', 30), ('pending', null::int)) x(status, hours);

  insert into public.analytics_events (name, anon_id, created_at) values
    ('signup_start', 'zzqa-a-' || run, '2001-01-02+01'), ('signup_start', 'zzqa-a-' || run, '2001-01-03+01'),
    ('signup_start', 'zzqa-b-' || run, '2001-01-03+01'), ('cup_page_view', 'zzqa-c-' || run, '2001-01-03+01');

  -- weekly active, both definitions; the test cup's p4 and p5 must not appear
  select * into r from public.v_weekly_active_players where week_start = date '2001-01-01';
  if (r.entered_active, r.playing_active) is distinct from (2, 1) then raise exception 'active wk1 %', r; end if;
  select * into r from public.v_weekly_active_players where week_start = date '2001-01-08';
  if (r.entered_active, r.playing_active) is distinct from (2, 1) then raise exception 'active wk2 %', r; end if;

  -- funnel: 2 anon starts, 5 confirmed, 2 completed, 2 entered within 7 days
  select * into r from public.v_signup_funnel_weekly where week_start = date '2001-01-01';
  if (r.signup_starts, r.confirmed, r.profile_completed, r.entered_within_7d) is distinct from (2, 5, 2, 2) then
    raise exception 'funnel %', r; end if;

  -- fill and returning share; upcoming, cancelled and test cups are absent
  select * into r from public.v_cup_fill where tournament_id = c1;
  if (r.entrants, r.fill_pct, r.returning_entrants) is distinct from (2, 50.0, 0) then raise exception 'fill c1 %', r; end if;
  select * into r from public.v_cup_fill where tournament_id = c2;
  if (r.entrants, r.fill_pct, r.returning_entrants, r.returning_pct) is distinct from (2, 100.0, 1, 50.0) then
    raise exception 'fill c2 %', r; end if;
  select count(*) into n from public.v_cup_fill where tournament_id in (c_up, c_off, c_test);
  if n <> 0 then raise exception 'fill lists % cups it should not', n; end if;

  -- cadence: c2 follows c1 by 7 days, not the cancelled or test cup in between
  select days_since_previous into n from public.v_cup_cadence where tournament_id = c2;
  if n is distinct from 7 then raise exception 'cadence %', n; end if;
  select count(*) into n from public.v_cup_cadence where tournament_id in (c_up, c_off, c_test);
  if n <> 0 then raise exception 'cadence lists % cups it should not', n; end if;
  if exists (select 1 from public.v_real_tournaments where id = c_test) then raise exception 'test cup is real'; end if;

  -- repeat distribution: never entered +3 (p4, p5, p6), one cup +2, two cups +1
  select coalesce(sum(players) filter (where cups_entered = 0), 0) - rep0 as n0,
         coalesce(sum(players) filter (where cups_entered = 1), 0) - rep1 as n1,
         coalesce(sum(players) filter (where cups_entered = 2), 0) - rep2 as n2
    into r from public.v_repeat_play;
  if (r.n0, r.n1, r.n2) is distinct from (3, 2, 1) then raise exception 'repeat %', r; end if;

  -- payouts: the old unresolved request counts against the 24h promise
  select * into r from public.v_payout_sla where week_start = date '2001-01-01';
  if (r.requests, r.resolved, r.median_hours, r.p90_hours, r.within_24h, r.pct_within_24h)
     is distinct from (4, 3, 10.0, 26.0, 2, 50.0) then raise exception 'payout %', r; end if;

  select dormant - gap_old as older, recent - gap_new as newer into r from public.v_profile_completion_gap;
  if (r.older, r.newer) is distinct from (2, 1) then raise exception 'completion gap %', r; end if;

  -- privileges
  foreach role_name in array array['anon', 'authenticated'] loop
    foreach v in array views loop
      if has_table_privilege(role_name, 'public.' || v, 'select') then raise exception '% can read %', role_name, v; end if;
    end loop;
    foreach v in array array['analytics_events', 'cron_heartbeats'] loop
      if has_table_privilege(role_name, 'public.' || v, 'select, insert, update, delete, truncate') then
        raise exception '% can read or write %', role_name, v; end if;
    end loop;
    if has_function_privilege(role_name, 'public.analytics_auth_users()', 'execute') then
      raise exception '% can execute analytics_auth_users', role_name; end if;
  end loop;
  -- and really are refused when they try
  foreach role_name in array array['anon', 'authenticated'] loop
    execute format('set local role %I', role_name);
    begin
      perform * from public.analytics_auth_users();
      raise exception '% called analytics_auth_users', role_name;
    exception when insufficient_privilege then null; end;
    begin
      perform 1 from public.analytics_events;
      raise exception '% read events', role_name;
    exception when insufficient_privilege then null; end;
    begin
      insert into public.analytics_events (name, anon_id) values ('join_click', 'zzqa');
      raise exception '% wrote events', role_name;
    exception when insufficient_privilege then null; end;
    reset role;
  end loop;

  -- the service role really can read every view (they run with the caller's rights)
  set local role service_role;
  foreach v in array views loop execute format('select count(*) from public.%I', v) into n; end loop;
  insert into public.cron_heartbeats (job, last_status) values ('zzqa', 'ok');
  insert into public.analytics_events (name, anon_id) values ('join_click', 'zzqa');
  reset role;

  select count(*) into n from cron.job where jobname = 'prune-analytics-events';
  if n <> 1 then raise exception 'prune job missing'; end if;

  raise exception 'ALL_PASSED_ROLLBACK';
end $$;
