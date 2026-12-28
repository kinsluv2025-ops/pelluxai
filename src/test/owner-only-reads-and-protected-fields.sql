-- Run against Lovable Cloud with the SQL tool. All synthetic fixtures roll back.
BEGIN;
DO $$
DECLARE
  admin_id uuid; u uuid; v uuid; u_project uuid; v_project uuid;
  fb uuid; k uuid; n int; ts timestamptz;
BEGIN
  SELECT user_id INTO admin_id FROM public.user_roles LIMIT 1;
  SELECT user_id, min(id::text)::uuid INTO u, u_project FROM public.projects
    WHERE user_id NOT IN (SELECT user_id FROM public.user_roles) GROUP BY 1 ORDER BY 1 LIMIT 1;
  SELECT user_id, min(id::text)::uuid INTO v, v_project FROM public.projects
    WHERE user_id NOT IN (SELECT user_id FROM public.user_roles) AND user_id <> u GROUP BY 1 ORDER BY 1 LIMIT 1;
  IF admin_id IS NULL OR u IS NULL OR v IS NULL THEN RAISE EXCEPTION 'An admin and two project owners are required'; END IF;

  INSERT INTO public.credit_purchases(user_id, pack_id, credits, amount_cents, currency, status)
    VALUES(u, 'synthetic', 1, 100, 'usd', 'pending');
  INSERT INTO public.generations(user_id, type, prompt, status) VALUES(u, 'image', 'synthetic private prompt', 'done');
  INSERT INTO public.sandboxes(user_id, project_id, provider, status, logs) VALUES(u, u_project, 'e2b', 'stopped', 'synthetic');
  INSERT INTO public.reply_feedback(user_id, project_id, reply_key, rating) VALUES(u, u_project, 'synthetic-key', 'up') RETURNING id INTO fb;
  INSERT INTO public.user_api_keys(user_id, key_prefix, key_hash) VALUES(u, 'syn', 'synthetic-hash') RETURNING id INTO k;

  -- An administrator reads none of another account's rows directly.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM public.credit_purchases WHERE user_id <> admin_id;
  IF n <> 0 THEN RAISE EXCEPTION 'admin can read other purchases'; END IF;
  SELECT count(*) INTO n FROM public.generations WHERE user_id <> admin_id;
  IF n <> 0 THEN RAISE EXCEPTION 'admin can read other generations'; END IF;
  SELECT count(*) INTO n FROM public.sandboxes WHERE user_id <> admin_id;
  IF n <> 0 THEN RAISE EXCEPTION 'admin can read other sandboxes'; END IF;
  RESET ROLE;

  -- The owner still reads their own rows.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM public.credit_purchases WHERE pack_id = 'synthetic';
  IF n <> 1 THEN RAISE EXCEPTION 'owner cannot read own purchase'; END IF;
  SELECT count(*) INTO n FROM public.generations WHERE prompt = 'synthetic private prompt';
  IF n <> 1 THEN RAISE EXCEPTION 'owner cannot read own generation'; END IF;
  SELECT count(*) INTO n FROM public.sandboxes WHERE logs = 'synthetic';
  IF n <> 1 THEN RAISE EXCEPTION 'owner cannot read own sandbox'; END IF;

  -- A rating cannot be moved to someone else's project, but can still be changed.
  BEGIN
    UPDATE public.reply_feedback SET project_id = v_project WHERE id = fb;
    RAISE EXCEPTION 'feedback moved to another project';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  UPDATE public.reply_feedback SET rating = 'down' WHERE id = fb;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'owner cannot change own rating'; END IF;

  -- The last-used time of a key is server-only; the name stays editable.
  BEGIN
    UPDATE public.user_api_keys SET last_used_at = now() WHERE id = k;
    RAISE EXCEPTION 'owner changed last_used_at';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'This key field cannot be changed.' THEN RAISE; END IF;
  END;
  -- The creation date of a key is fixed by the server.
  BEGIN
    UPDATE public.user_api_keys SET created_at = now() - interval '1 year' WHERE id = k;
    RAISE EXCEPTION 'owner changed created_at';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'This key field cannot be changed.' THEN RAISE; END IF;
  END;
  UPDATE public.user_api_keys SET name = 'Renamed' WHERE id = k;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'owner cannot rename own key'; END IF;
  INSERT INTO public.user_api_keys(user_id, key_prefix, key_hash, last_used_at)
    VALUES(u, 'syn', 'synthetic-hash-2', now()) RETURNING last_used_at INTO ts;
  IF ts IS NOT NULL THEN RAISE EXCEPTION 'owner set last_used_at on insert'; END IF;
  INSERT INTO public.user_api_keys(user_id, key_prefix, key_hash, created_at)
    VALUES(u, 'syn', 'synthetic-hash-3', now() - interval '1 year') RETURNING created_at INTO ts;
  IF ts < now() - interval '1 minute' THEN RAISE EXCEPTION 'owner backdated created_at on insert'; END IF;
  -- A new key cannot start out revoked, and the revocation time is the server's clock.
  INSERT INTO public.user_api_keys(user_id, key_prefix, key_hash, revoked_at)
    VALUES(u, 'syn', 'synthetic-hash-4', now() - interval '1 year') RETURNING revoked_at INTO ts;
  IF ts IS NOT NULL THEN RAISE EXCEPTION 'owner created an already-revoked key'; END IF;
  UPDATE public.user_api_keys SET revoked_at = now() - interval '1 year' WHERE id = k RETURNING revoked_at INTO ts;
  IF ts IS NULL OR ts < now() - interval '1 minute' THEN RAISE EXCEPTION 'owner chose the revocation time'; END IF;
  BEGIN
    UPDATE public.user_api_keys SET revoked_at = NULL WHERE id = k;
    RAISE EXCEPTION 'owner un-revoked a key';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'This key field cannot be changed.' THEN RAISE; END IF;
  END;
  RESET ROLE;

  -- The server still records usage.
  UPDATE public.user_api_keys SET last_used_at = now() WHERE id = k;
END $$;
ROLLBACK;
