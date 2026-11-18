CREATE TABLE public.app_databases (
  project_id uuid PRIMARY KEY,
  schema_name text NOT NULL UNIQUE,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.app_databases TO service_role;
ALTER TABLE public.app_databases ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.app_db_migrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL,
  version integer NOT NULL,
  name text NOT NULL,
  sql text NOT NULL,
  status text NOT NULL DEFAULT 'applied',
  error text,
  applied_by uuid,
  applied_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, version)
);
GRANT ALL ON public.app_db_migrations TO service_role;
ALTER TABLE public.app_db_migrations ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.appdb_provision(_project_id uuid, _user uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s text := 'appdb_' || replace(_project_id::text, '-', '');
BEGIN
  IF EXISTS (SELECT 1 FROM public.app_databases WHERE project_id = _project_id) THEN RETURN s; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = s) THEN
    EXECUTE format('CREATE ROLE %I NOLOGIN NOINHERIT', s);
  END IF;
  EXECUTE format('GRANT %I TO %I', s, current_user);
  EXECUTE format('CREATE SCHEMA IF NOT EXISTS %I AUTHORIZATION %I', s, s);
  INSERT INTO public.app_databases(project_id, schema_name, created_by) VALUES (_project_id, s, _user);
  RETURN s;
END $$;

CREATE OR REPLACE FUNCTION public.appdb_exec(_project_id uuid, _sql text, _params jsonb DEFAULT '[]'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s text; q text := _sql; res jsonb; n bigint; i int;
BEGIN
  SELECT schema_name INTO s FROM public.app_databases WHERE project_id = _project_id;
  IF s IS NULL THEN RAISE EXCEPTION 'Database not created yet'; END IF;
  IF q ~* '(\mreset\M|session_authorization|set_config|\mset\s+(local\s+|session\s+)?(role|search_path|session)\M|\mcopy\M|\mlo_|pg_read|pg_ls|dblink|\msecurity\s+definer\M)' THEN
    RAISE EXCEPTION 'That command is not allowed in an app database';
  END IF;
  IF jsonb_typeof(_params) = 'array' THEN
    FOR i IN REVERSE jsonb_array_length(_params)..1 LOOP
      q := replace(q, '$' || i, quote_nullable(_params->>(i-1)));
    END LOOP;
  END IF;
  PERFORM set_config('statement_timeout', '10000', true);
  PERFORM set_config('search_path', quote_ident(s), true);
  EXECUTE format('SET LOCAL ROLE %I', s);
  IF q ~* '^\s*(select|with|values|table)\M' THEN
    EXECUTE format('SELECT coalesce(jsonb_agg(t), ''[]''::jsonb) FROM (%s) t', regexp_replace(q, ';\s*$', '')) INTO res;
    RESET ROLE;
    RETURN jsonb_build_object('rows', res, 'rowCount', jsonb_array_length(res));
  ELSIF q ~* '^\s*(insert|update|delete)\M' AND q ~* '\mreturning\M' THEN
    EXECUTE format('WITH t AS (%s) SELECT coalesce(jsonb_agg(t), ''[]''::jsonb) FROM t', regexp_replace(q, ';\s*$', '')) INTO res;
    RESET ROLE;
    RETURN jsonb_build_object('rows', res, 'rowCount', jsonb_array_length(res));
  ELSE
    EXECUTE q;
    GET DIAGNOSTICS n = ROW_COUNT;
    RESET ROLE;
    RETURN jsonb_build_object('rows', '[]'::jsonb, 'rowCount', n);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.appdb_schema(_project_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('table', t.table_name, 'columns', (
    SELECT jsonb_agg(jsonb_build_object('name', c.column_name, 'type', c.data_type, 'nullable', c.is_nullable = 'YES', 'default', c.column_default) ORDER BY c.ordinal_position)
    FROM information_schema.columns c WHERE c.table_schema = t.table_schema AND c.table_name = t.table_name
  )) ORDER BY t.table_name), '[]'::jsonb)
  FROM information_schema.tables t
  JOIN public.app_databases d ON d.schema_name = t.table_schema
  WHERE d.project_id = _project_id
$$;

REVOKE ALL ON FUNCTION public.appdb_provision(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.appdb_exec(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.appdb_schema(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.appdb_provision(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.appdb_exec(uuid, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.appdb_schema(uuid) TO service_role;