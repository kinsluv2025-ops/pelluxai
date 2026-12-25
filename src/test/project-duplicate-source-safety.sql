-- Run against Lovable Cloud with the SQL tool. All synthetic fixtures roll back.
BEGIN;
DO $$
DECLARE
  owner_id uuid;
  source_id uuid;
  account_id uuid;
  copy_id uuid;
  before_project jsonb;
  before_files jsonb;
  before_config jsonb;
BEGIN
  SELECT user_id INTO owner_id FROM public.projects LIMIT 1;
  IF owner_id IS NULL THEN RAISE EXCEPTION 'A project owner is required for this check'; END IF;
  INSERT INTO public.projects(user_id, name, description)
    VALUES(owner_id, 'Synthetic duplicate safety source', 'Never published or traded') RETURNING id INTO source_id;
  INSERT INTO public.project_files(project_id, user_id, path, content)
    VALUES(source_id, owner_id, 'src/bot.ts', 'const guard = "/api/public/project-runner-guard/' || source_id || '";');
  INSERT INTO public.project_accounts(project_id, email)
    VALUES(source_id, 'duplicate-safety@example.invalid') RETURNING id INTO account_id;
  INSERT INTO public.project_fn_config(project_id, account_id, config_key, config_value)
    VALUES(source_id, account_id, 'is_running', 'true');
  -- Synthetic running flag only; no scheduler is called and the transaction never commits.
  SELECT to_jsonb(p) INTO before_project FROM public.projects p WHERE id=source_id;
  SELECT jsonb_agg(to_jsonb(f) ORDER BY path) INTO before_files FROM public.project_files f WHERE project_id=source_id;
  SELECT jsonb_agg(to_jsonb(c) ORDER BY config_key) INTO before_config FROM public.project_fn_config c WHERE project_id=source_id;
  PERFORM set_config('request.jwt.claim.sub', owner_id::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', owner_id, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  copy_id := public.duplicate_project(source_id, 'Synthetic safety copy', 'unconnected test client');
  RESET ROLE;
  IF (SELECT to_jsonb(p) FROM public.projects p WHERE id=source_id) IS DISTINCT FROM before_project THEN
    RAISE EXCEPTION 'Duplicate changed the original project'; END IF;
  IF (SELECT jsonb_agg(to_jsonb(f) ORDER BY path) FROM public.project_files f WHERE project_id=source_id) IS DISTINCT FROM before_files THEN
    RAISE EXCEPTION 'Duplicate changed the original files'; END IF;
  IF (SELECT jsonb_agg(to_jsonb(c) ORDER BY config_key) FROM public.project_fn_config c WHERE project_id=source_id) IS DISTINCT FROM before_config THEN
    RAISE EXCEPTION 'Duplicate stopped or changed the original bot'; END IF;
  IF EXISTS(SELECT 1 FROM public.project_fn_config WHERE project_id=copy_id)
     OR EXISTS(SELECT 1 FROM public.project_accounts WHERE project_id=copy_id) THEN
    RAISE EXCEPTION 'Copy inherited live bot state or accounts'; END IF;
  IF (SELECT is_published FROM public.projects WHERE id=copy_id) THEN
    RAISE EXCEPTION 'Copy was published automatically'; END IF;
  IF (SELECT content FROM public.project_files WHERE project_id=copy_id AND path='src/bot.ts')
      <> 'const guard = "/api/public/project-runner-guard/' || copy_id || '";' THEN
    RAISE EXCEPTION 'Copy still targets the original Pellux runner'; END IF;
  RAISE NOTICE 'PASS: original project, files and running flag unchanged; copy unpublished, no accounts or bot state; guard points at copy';
END $$;
ROLLBACK;