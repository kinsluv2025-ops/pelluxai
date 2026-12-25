-- Run against Lovable Cloud with the SQL tool. All synthetic fixtures roll back.
BEGIN;
DO $$
DECLARE
  u uuid; v uuid; u_project uuid; v_project uuid;
  u_conv uuid; v_conv uuid; u_ver uuid; v_ver uuid; own_file uuid; own_msg uuid; n int;
BEGIN
  SELECT user_id, min(id::text)::uuid INTO u, u_project FROM public.projects GROUP BY 1 ORDER BY 1 LIMIT 1;
  SELECT user_id, min(id::text)::uuid INTO v, v_project FROM public.projects WHERE user_id <> u GROUP BY 1 ORDER BY 1 LIMIT 1;
  IF u IS NULL OR v IS NULL THEN RAISE EXCEPTION 'Two project owners are required'; END IF;

  INSERT INTO public.conversations(user_id, title) VALUES(u, 'synthetic u') RETURNING id INTO u_conv;
  INSERT INTO public.conversations(user_id, title) VALUES(v, 'synthetic v') RETURNING id INTO v_conv;
  INSERT INTO public.project_versions(project_id, user_id, version_number) VALUES(v_project, v, 999001) RETURNING id INTO v_ver;
  -- Rows as the old rules allowed them: owned by u but attached to v's things.
  INSERT INTO public.messages(conversation_id, user_id, role, content) VALUES(v_conv, u, 'user', 'synthetic stray');
  INSERT INTO public.project_files(project_id, user_id, path, content) VALUES(v_project, u, '__synthetic__/stray.txt', 'x');
  INSERT INTO public.project_versions(project_id, user_id, version_number) VALUES(v_project, u, 999002);
  INSERT INTO public.project_version_files(version_id, user_id, path, content) VALUES(v_ver, u, '__synthetic__/stray.txt', 'x');

  PERFORM set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  -- Stray rows are neither readable nor deletable.
  SELECT count(*) INTO n FROM public.messages WHERE content = 'synthetic stray';
  IF n <> 0 THEN RAISE EXCEPTION 'reads message in another conversation'; END IF;
  SELECT count(*) INTO n FROM public.project_files WHERE path = '__synthetic__/stray.txt';
  IF n <> 0 THEN RAISE EXCEPTION 'reads file in another project'; END IF;
  SELECT count(*) INTO n FROM public.project_versions WHERE version_number = 999002;
  IF n <> 0 THEN RAISE EXCEPTION 'reads version in another project'; END IF;
  SELECT count(*) INTO n FROM public.project_version_files WHERE path = '__synthetic__/stray.txt';
  IF n <> 0 THEN RAISE EXCEPTION 'reads version file in another version'; END IF;
  DELETE FROM public.project_files WHERE path = '__synthetic__/stray.txt';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'deletes file in another project'; END IF;

  -- Nothing can be added under someone else's conversation, project or version.
  BEGIN
    INSERT INTO public.messages(conversation_id, user_id, role, content) VALUES(v_conv, u, 'user', 'x');
    RAISE EXCEPTION 'added message to another conversation';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.project_files(project_id, user_id, path, content) VALUES(v_project, u, '__synthetic__/new.txt', 'x');
    RAISE EXCEPTION 'added file to another project';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.project_versions(project_id, user_id, version_number) VALUES(v_project, u, 999003);
    RAISE EXCEPTION 'added version to another project';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.project_version_files(version_id, user_id, path, content) VALUES(v_ver, u, '__synthetic__/new.txt', 'x');
    RAISE EXCEPTION 'added version file to another version';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- The owner's normal work still goes through.
  INSERT INTO public.messages(conversation_id, user_id, role, content) VALUES(u_conv, u, 'user', 'synthetic own') RETURNING id INTO own_msg;
  INSERT INTO public.project_files(project_id, user_id, path, content) VALUES(u_project, u, '__synthetic__/own.txt', 'x') RETURNING id INTO own_file;
  INSERT INTO public.project_versions(project_id, user_id, version_number) VALUES(u_project, u, 999004) RETURNING id INTO u_ver;
  INSERT INTO public.project_version_files(version_id, user_id, path, content) VALUES(u_ver, u, '__synthetic__/own.txt', 'x');
  UPDATE public.project_files SET content = 'y' WHERE id = own_file;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'owner cannot edit own file'; END IF;
  SELECT count(*) INTO n FROM public.project_files WHERE project_id = u_project;
  IF n < 1 THEN RAISE EXCEPTION 'owner cannot read own files'; END IF;

  -- Own rows cannot be moved under someone else's parent.
  BEGIN
    UPDATE public.project_files SET project_id = v_project WHERE id = own_file;
    RAISE EXCEPTION 'moved file to another project';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.project_versions SET project_id = v_project WHERE id = u_ver;
    RAISE EXCEPTION 'moved version to another project';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.messages SET conversation_id = v_conv WHERE id = own_msg;
    RAISE EXCEPTION 'moved message to another conversation';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  DELETE FROM public.project_files WHERE id = own_file;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'owner cannot delete own file'; END IF;
  RESET ROLE;
END $$;
ROLLBACK;
