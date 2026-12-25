-- Run against Lovable Cloud with the SQL tool. All synthetic fixtures roll back.
BEGIN;
DO $$
DECLARE admin_id uuid; u uuid; n int;
BEGIN
  SELECT user_id INTO admin_id FROM public.user_roles LIMIT 1;
  SELECT user_id INTO u FROM public.projects WHERE user_id <> admin_id LIMIT 1;
  IF admin_id IS NULL OR u IS NULL THEN RAISE EXCEPTION 'An admin and another project owner are required'; END IF;
  INSERT INTO public.conversations(user_id, title) VALUES(u, 'synthetic other'), (admin_id, 'synthetic admin');
  INSERT INTO public.api_usage(user_id, provider, operation) VALUES(u, 'synthetic', 'x'), (admin_id, 'synthetic', 'x');
  INSERT INTO public.user_roles(user_id, role) VALUES(u, 'ANALYST');

  PERFORM set_config('request.jwt.claims', json_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  IF NOT extensions.is_admin(admin_id) THEN RAISE EXCEPTION 'fixture account is not an admin'; END IF;
  SELECT count(*) INTO n FROM public.conversations WHERE user_id <> admin_id;
  IF n <> 0 THEN RAISE EXCEPTION 'admin reads other conversations'; END IF;
  SELECT count(*) INTO n FROM public.projects WHERE user_id <> admin_id;
  IF n <> 0 THEN RAISE EXCEPTION 'admin reads other projects'; END IF;
  SELECT count(*) INTO n FROM public.api_usage WHERE user_id <> admin_id;
  IF n <> 0 THEN RAISE EXCEPTION 'admin reads other usage'; END IF;
  SELECT count(*) INTO n FROM public.profiles WHERE id <> admin_id;
  IF n <> 0 THEN RAISE EXCEPTION 'admin reads other profiles'; END IF;
  SELECT count(*) INTO n FROM public.user_roles WHERE user_id <> admin_id;
  IF n <> 0 THEN RAISE EXCEPTION 'admin reads other roles'; END IF;

  -- The admin's own data is still there.
  SELECT count(*) INTO n FROM public.conversations WHERE title = 'synthetic admin';
  IF n <> 1 THEN RAISE EXCEPTION 'admin cannot read own conversation'; END IF;
  SELECT count(*) INTO n FROM public.projects;
  IF n < 1 THEN RAISE EXCEPTION 'admin cannot read own projects'; END IF;
  SELECT count(*) INTO n FROM public.api_usage WHERE provider = 'synthetic';
  IF n <> 1 THEN RAISE EXCEPTION 'admin cannot read own usage'; END IF;
  SELECT count(*) INTO n FROM public.profiles;
  IF n <> 1 THEN RAISE EXCEPTION 'admin cannot read own profile'; END IF;
  SELECT count(*) INTO n FROM public.user_roles;
  IF n < 1 THEN RAISE EXCEPTION 'admin cannot read own roles'; END IF;
  RESET ROLE;

  -- Another account still reads its own rows.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM public.conversations WHERE title = 'synthetic other';
  IF n <> 1 THEN RAISE EXCEPTION 'owner cannot read own conversation'; END IF;
  SELECT count(*) INTO n FROM public.projects;
  IF n < 1 THEN RAISE EXCEPTION 'owner cannot read own projects'; END IF;
  RESET ROLE;
END $$;
ROLLBACK;
