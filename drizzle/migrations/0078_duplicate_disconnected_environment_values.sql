CREATE OR REPLACE FUNCTION public.disconnect_duplicate_file(_path text, _content text, _values jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $fn$
DECLARE _out text := _content; _value text; _match text[];
BEGIN
  IF _path ~ '(^|/)(package\.json|package-lock\.json|npm-shrinkwrap\.json|bun\.lockb?|yarn\.lock|pnpm-lock\.yaml)$' THEN RETURN _out; END IF;
  FOR _match IN SELECT regexp_matches(_out, $rx$(["']?([A-Za-z_][A-Za-z0-9_-]*)["']?[ \t]*[:=][ \t]*["']([^"'\r\n]+)["'])$rx$, 'g') LOOP
    IF public.duplicate_service_setting(_match[2]) THEN
      _out := replace(_out, _match[1], replace(_match[1], _match[3], CASE WHEN _match[3] ~* '^https?://' THEN 'https://not-connected.invalid' ELSE 'not-connected' END));
    END IF;
  END LOOP;
  FOR _value IN SELECT value FROM jsonb_array_elements_text(coalesce(_values, '[]'::jsonb)) AS entries(value) ORDER BY length(value) DESC LOOP
    IF length(_value) >= 8 THEN
      _out := replace(_out, _value, CASE WHEN _value ~* '^https?://' THEN 'https://not-connected.invalid' ELSE 'not-connected' END);
    END IF;
  END LOOP;
  _out := regexp_replace(_out, 'https://[A-Za-z0-9-]+\.supabase\.co', 'https://not-connected.invalid', 'gi');
  _out := regexp_replace(_out, 'eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+', 'not-connected', 'g');
  _out := regexp_replace(_out, 'sb_publishable_[A-Za-z0-9_-]+', 'not-connected', 'g');
  IF _path ~ '^\.env(\.[A-Za-z0-9_.-]+)?$' THEN
    SELECT coalesce(string_agg(CASE WHEN public.duplicate_service_setting(substring(line FROM '^(?:export[ \t]+)?([A-Za-z_][A-Za-z0-9_]*)[ \t]*='))
      THEN regexp_replace(line, '^((?:export[ \t]+)?[A-Za-z_][A-Za-z0-9_]*[ \t]*=).*$', '\1') || CASE WHEN line ~* $rx$=[ \t]*["']?https?://$rx$ THEN 'https://not-connected.invalid' ELSE 'not-connected' END
      ELSE line END, E'\n' ORDER BY ord), '')
      INTO _out FROM regexp_split_to_table(_out, E'\n') WITH ORDINALITY AS lines(line, ord);
  END IF;
  RETURN _out;
END;
$fn$;