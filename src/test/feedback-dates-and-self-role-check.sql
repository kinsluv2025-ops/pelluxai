-- Run against Lovable Cloud with the SQL tool. Every change is undone: the block always ends by raising.
-- Success ends with "ROLLBACK_OK"; any other message is a failed check.
DO $$
DECLARE
  u uuid; p uuid; f uuid; staff uuid; staff_role public.app_role; c timestamptz; m timestamptz; ok boolean;
BEGIN
  SELECT user_id, id INTO u, p FROM public.projects ORDER BY created_at LIMIT 1;
  IF p IS NULL THEN RAISE EXCEPTION 'No project to test with'; END IF;
  SELECT user_id, role INTO staff, staff_role FROM public.user_roles LIMIT 1;
  IF staff IS NULL THEN RAISE EXCEPTION 'No staff role to test with'; END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  -- A user cannot choose their feedback's dates when adding it.
  INSERT INTO public.reply_feedback (user_id, project_id, reply_key, rating, created_at, updated_at)
  VALUES (u, p, 'rule-test-' || gen_random_uuid(), 'up', '2099-01-01', '2099-01-01') RETURNING id, created_at, updated_at INTO f, c, m;
  IF c > now() OR m > now() THEN RAISE EXCEPTION 'FAIL: user chose the dates of new feedback'; END IF;

  -- Nor when changing it; the rating itself still changes.
  UPDATE public.reply_feedback SET rating = 'down', created_at = '2001-01-01', updated_at = '2099-01-01' WHERE id = f;
  IF NOT FOUND THEN RAISE EXCEPTION 'Owner could not change own feedback'; END IF;
  IF (SELECT created_at <> c OR updated_at > now() OR rating <> 'down' FROM public.reply_feedback WHERE id = f) THEN
    RAISE EXCEPTION 'FAIL: user changed feedback dates';
  END IF;

  -- A signed-in user learns nothing about another account's staff role.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  IF extensions.has_role(staff, staff_role) THEN RAISE EXCEPTION 'FAIL: stranger read another account''s staff role'; END IF;

  -- The staff member still sees their own role, and the server sees any.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  IF NOT extensions.has_role(staff, staff_role) THEN RAISE EXCEPTION 'FAIL: own role check stopped working'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  SELECT extensions.has_role(staff, staff_role) INTO ok;
  IF NOT ok THEN RAISE EXCEPTION 'FAIL: server role check stopped working'; END IF;

  IF NOT extensions.is_admin(staff) AND staff_role IN ('SUPER_ADMIN', 'ADMIN') THEN RAISE EXCEPTION 'FAIL: admin check stopped working'; END IF;

  -- A suspended account passes no staff check, for itself or for the server; un-suspending restores it.
  UPDATE public.profiles SET suspended = true WHERE id = staff;
  IF extensions.has_role(staff, staff_role) OR extensions.is_admin(staff) THEN RAISE EXCEPTION 'FAIL: server honoured a suspended staff role'; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  IF extensions.has_role(staff, staff_role) OR extensions.is_admin(staff) THEN RAISE EXCEPTION 'FAIL: suspended staff passed own check'; END IF;
  RESET ROLE;
  UPDATE public.profiles SET suspended = false WHERE id = staff;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  IF NOT extensions.has_role(staff, staff_role) THEN RAISE EXCEPTION 'FAIL: un-suspended staff role not restored'; END IF;

  RAISE EXCEPTION 'ROLLBACK_OK';
END $$;
