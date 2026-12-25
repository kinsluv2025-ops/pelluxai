CREATE OR REPLACE FUNCTION public.duplicate_service_setting(_name text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT _name ~* '(API_?KEY|SECRET|TOKEN|PASSWORD|CLIENT_?ID|ACCESS_?KEY|PRIVATE_?KEY|CONNECTION_?STRING|BASE_?URL|^(VITE_|NEXT_PUBLIC_|PUBLIC_)?(SUPABASE|FIREBASE|APPWRITE|AWS|STRIPE|RESEND|LIVEKIT|WEBshare|LBANK|OPENAI|ANTHROPIC|GEMINI|DATABASE|REDIS)|((API|SERVICE|DATABASE|DB|PROXY)[A-Za-z0-9_]*(URL|URI|HOST|ENDPOINT)))';
$$;
REVOKE ALL ON FUNCTION public.duplicate_service_setting(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.duplicate_service_setting(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.disconnect_duplicate_file(_path text, _content text, _values jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $fn$
DECLARE _out text := _content; _value text; _match text[];
BEGIN
  -- Recognized literal settings, including short passwords, keep their syntax but not their value.
  FOR _match IN SELECT regexp_matches(_out, $rx$(["']?([A-Za-z_][A-Za-z0-9_-]*)["']?[ \t]*[:=][ \t]*["']([^"'\r\n]+)["'])$rx$, 'g') LOOP
    IF public.duplicate_service_setting(_match[2]) THEN
      _out := replace(_out, _match[1], replace(_match[1], _match[3], 'not-connected'));
    END IF;
  END LOOP;
  -- Addresses/credentials named in a connection setting are neutralized in all copied files.
  FOR _value IN SELECT jsonb_array_elements_text(coalesce(_values, '[]'::jsonb)) ORDER BY length(value) DESC LOOP
    IF length(_value) >= 8 THEN
      _out := replace(_out, _value, CASE WHEN _value ~* '^https?://' THEN 'https://not-connected.invalid' ELSE 'not-connected' END);
    END IF;
  END LOOP;
  -- Recognize direct external database addresses even when the client uses positional arguments.
  _out := regexp_replace(_out, 'https://[A-Za-z0-9-]+\.supabase\.co', 'https://not-connected.invalid', 'gi');
  _out := regexp_replace(_out, 'eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+', 'not-connected', 'g');
  IF _path ~ '^\.env(\.[A-Za-z0-9_.-]+)?$' THEN
    SELECT coalesce(string_agg(CASE WHEN public.duplicate_service_setting(substring(line FROM '^(?:export[ \t]+)?([A-Za-z_][A-Za-z0-9_]*)[ \t]*='))
      THEN regexp_replace(line, '^((?:export[ \t]+)?[A-Za-z_][A-Za-z0-9_]*[ \t]*=).*$', '\1') ELSE line END, E'\n' ORDER BY ord), '')
      INTO _out FROM regexp_split_to_table(_out, E'\n') WITH ORDINALITY AS lines(line, ord);
  END IF;
  RETURN _out;
END;
$fn$;
REVOKE ALL ON FUNCTION public.disconnect_duplicate_file(text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.disconnect_duplicate_file(text, text, jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.duplicate_project_with_integrations(_source uuid, _name text, _unconnected_client text, _disconnect_external boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $fn$
DECLARE _new uuid; _values jsonb;
BEGIN
  -- The existing atomic owner-only copy also disconnects the original's own Cloud backend.
  _new := public.duplicate_project(_source, _name, _unconnected_client);
  IF _disconnect_external THEN
    -- Derive replacement values from the newly copied files, never from another owner's rows.
    SELECT coalesce(jsonb_agg(DISTINCT value), '[]'::jsonb) INTO _values FROM (
      SELECT m[2] AS value FROM public.project_files f
      CROSS JOIN LATERAL regexp_matches(f.content, $rx$["']?([A-Za-z_][A-Za-z0-9_-]*)["']?[ \t]*[:=][ \t]*["']([^"'\r\n]+)["']$rx$, 'g') AS m
      WHERE f.project_id = _new AND f.user_id = auth.uid() AND public.duplicate_service_setting(m[1])
      UNION
      SELECT btrim(m[2], E' \t\r') AS value FROM public.project_files f
      CROSS JOIN LATERAL regexp_matches(f.content, $rx$^(?:export[ \t]+)?([A-Za-z_][A-Za-z0-9_]*)[ \t]*=[ \t]*([^"'\r\n][^\r\n]*)$rx$, 'gn') AS m
      WHERE f.project_id = _new AND f.user_id = auth.uid() AND f.path ~ '^\.env(\.[A-Za-z0-9_.-]+)?$' AND public.duplicate_service_setting(m[1])
    ) settings WHERE length(value) >= 8;
    UPDATE public.project_files SET content = public.disconnect_duplicate_file(path, content, _values)
    WHERE project_id = _new AND user_id = auth.uid();
  END IF;
  RETURN _new;
END;
$fn$;
REVOKE ALL ON FUNCTION public.duplicate_project_with_integrations(uuid, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.duplicate_project_with_integrations(uuid, text, text, boolean) TO authenticated, service_role;