CREATE OR REPLACE FUNCTION public.appdb_exec(_project_id uuid, _sql text, _params jsonb DEFAULT '[]'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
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
    EXECUTE format('SELECT coalesce(jsonb_agg(__r), ''[]''::jsonb) FROM (%s) __r', regexp_replace(q, ';\s*$', '')) INTO res;
    RESET ROLE;
    RETURN jsonb_build_object('rows', res, 'rowCount', jsonb_array_length(res));
  ELSIF q ~* '^\s*(insert|update|delete)\M' AND q ~* '\mreturning\M' THEN
    EXECUTE format('WITH __r AS (%s) SELECT coalesce(jsonb_agg(__r), ''[]''::jsonb) FROM __r', regexp_replace(q, ';\s*$', '')) INTO res;
    RESET ROLE;
    RETURN jsonb_build_object('rows', res, 'rowCount', jsonb_array_length(res));
  ELSE
    EXECUTE q;
    GET DIAGNOSTICS n = ROW_COUNT;
    RESET ROLE;
    RETURN jsonb_build_object('rows', '[]'::jsonb, 'rowCount', n);
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.appdb_exec(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.appdb_exec(uuid, text, jsonb) TO service_role;