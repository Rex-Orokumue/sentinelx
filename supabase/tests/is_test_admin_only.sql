-- Run as one statement. Success is the error ALL_PASSED_ROLLBACK, which also
-- undoes every change.
DO $$
DECLARE
  moderator uuid;
  admin_id  uuid;
  cup       uuid;
BEGIN
  SELECT id INTO cup FROM public.tournaments WHERE NOT is_test LIMIT 1;
  SELECT user_id INTO admin_id FROM public.user_roles WHERE role = 'admin' LIMIT 1;
  SELECT u.id INTO moderator FROM auth.users u
   WHERE NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id) LIMIT 1;
  IF cup IS NULL OR admin_id IS NULL OR moderator IS NULL THEN RAISE EXCEPTION 'fixtures missing'; END IF;
  INSERT INTO public.user_roles (user_id, role) VALUES (moderator, 'moderator');

  PERFORM set_config('request.jwt.claims', json_build_object('sub', moderator, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    UPDATE public.tournaments SET is_test = true WHERE id = cup;
    RAISE EXCEPTION 'a moderator set is_test';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  UPDATE public.tournaments SET title = title WHERE id = cup;  -- other edits still work
  RESET ROLE;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  UPDATE public.tournaments SET is_test = true WHERE id = cup;
  IF NOT (SELECT is_test FROM public.tournaments WHERE id = cup) THEN RAISE EXCEPTION 'an admin could not set is_test'; END IF;
  RESET ROLE;

  RAISE EXCEPTION 'ALL_PASSED_ROLLBACK';
END $$;
