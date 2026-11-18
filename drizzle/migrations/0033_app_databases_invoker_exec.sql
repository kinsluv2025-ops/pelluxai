CREATE OR REPLACE FUNCTION public.appdb_provision(_project_id uuid, _user uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s text := 'appdb_' || replace(_project_id::text, '-', '');
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = s) THEN
    EXECUTE format('CREATE ROLE %I NOLOGIN NOINHERIT', s);
  END IF;
  EXECUTE format('GRANT %I TO %I', s, current_user);
  EXECUTE format('GRANT %I TO service_role', s);
  EXECUTE format('CREATE SCHEMA IF NOT EXISTS %I AUTHORIZATION %I', s, s);
  INSERT INTO public.app_databases(project_id, schema_name, created_by) VALUES (_project_id, s, _user)
  ON CONFLICT (project_id) DO NOTHING;
  RETURN s;
END $$;
ALTER FUNCTION public.appdb_exec(uuid, text, jsonb) SECURITY INVOKER;