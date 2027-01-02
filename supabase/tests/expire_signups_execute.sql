-- STAGING ONLY, one statement. Expected output: ALL_PASSED_ROLLBACK.
do $$
declare
  role_name text;
  job_user text;
  stale uuid := gen_random_uuid();
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    if has_function_privilege(role_name, 'public.expire_unconfirmed_signups()', 'execute') then
      raise exception '% can execute expire_unconfirmed_signups', role_name; end if;
    execute format('set local role %I', role_name);
    begin
      perform public.expire_unconfirmed_signups();
      raise exception '% ran expire_unconfirmed_signups', role_name;
    exception when insufficient_privilege then null; end;
    reset role;
  end loop;
  if not has_function_privilege('service_role', 'public.expire_unconfirmed_signups()', 'execute') then
    raise exception 'service_role lost execute'; end if;

  -- the hourly job, run as the role pg_cron uses, still removes a stale signup
  select username into job_user from cron.job where jobname = 'expire-unconfirmed-signups' and active;
  if job_user is null then raise exception 'hourly job missing or inactive'; end if;
  insert into auth.users (id, instance_id, aud, role, email, created_at)
  values (stale, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'zzqa_stale_' || substr(stale::text, 1, 8) || '@example.invalid', now() - interval '25 hours');
  execute format('set local role %I', job_user);
  perform public.expire_unconfirmed_signups();
  reset role;
  if exists (select 1 from auth.users where id = stale) then raise exception 'stale signup survived'; end if;

  raise exception 'ALL_PASSED_ROLLBACK';
end $$;
