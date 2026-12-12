CREATE OR REPLACE FUNCTION public.appdb_exec(_project_id uuid, _sql text, _params jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  s text; q text := ''; rest text := _sql; res jsonb; n bigint; m text[]; idx int; np int := 0;
BEGIN
  SELECT schema_name INTO s FROM public.app_databases WHERE project_id = _project_id;
  IF s IS NULL THEN RAISE EXCEPTION 'Database not created yet'; END IF;
  IF _sql ~* '(\mreset\M|session_authorization|set_config|\mset\s+(local\s+|session\s+)?(role|search_path|session)\M|\mcopy\M|\mlo_|pg_read|pg_ls|dblink|\msecurity\s+definer\M)' THEN
    RAISE EXCEPTION 'That command is not allowed in an app database';
  END IF;
  IF jsonb_typeof(_params) = 'array' THEN np := jsonb_array_length(_params); END IF;
  -- Single left-to-right pass: substituted values are never scanned again for placeholders.
  LOOP
    m := regexp_match(rest, '^(.*?)\$([0-9]+)(.*)$', 's');
    EXIT WHEN m IS NULL;
    idx := m[2]::int;
    IF idx >= 1 AND idx <= np THEN
      q := q || m[1] || quote_nullable(_params->>(idx-1));
    ELSE
      q := q || m[1] || '$' || m[2];
    END IF;
    rest := m[3];
  END LOOP;
  q := q || rest;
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
END $function$;