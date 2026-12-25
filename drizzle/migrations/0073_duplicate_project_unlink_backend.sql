DROP FUNCTION IF EXISTS public.duplicate_project(uuid, text);

CREATE OR REPLACE FUNCTION public.duplicate_project(_source uuid, _name text, _unconnected_client text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _src public.projects%ROWTYPE;
  _clean text := btrim(coalesce(_name, ''));
  _url text;
  _key text;
  _new uuid;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Sign in to duplicate a project.';
  END IF;
  IF char_length(_clean) < 1 OR char_length(_clean) > 80 THEN
    RAISE EXCEPTION 'Use a project name of 1 to 80 characters.';
  END IF;
  -- Owner only: admins can read other people's projects but must not copy them.
  SELECT * INTO _src FROM public.projects WHERE id = _source AND user_id = _uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Project not found.';
  END IF;
  _url := nullif(btrim(coalesce(_src.supabase_url, '')), '');
  _key := nullif(btrim(coalesce(_src.supabase_anon_key, '')), '');
  IF _url IS NOT NULL AND (coalesce(_unconnected_client, '') = '' OR char_length(_unconnected_client) > 5000) THEN
    RAISE EXCEPTION 'Could not duplicate the project.';
  END IF;

  -- Only descriptive fields are carried over; publishing, domains, listings and
  -- server-owned runtime fields keep their defaults on the copy.
  INSERT INTO public.projects (user_id, name, description, icon_url, logo_url, banner_url)
  VALUES (_uid, _clean, _src.description, _src.icon_url, _src.logo_url, _src.banner_url)
  RETURNING id INTO _new;

  -- 1) The copy never keeps the original's own cloud backend connection: the client file
  --    becomes the unconnected form, env lines naming it are dropped, and any other mention
  --    of its address or key is neutralised.
  -- 2) Any reference to the original project's ID points at the copy instead.
  INSERT INTO public.project_files (project_id, user_id, path, content)
  SELECT _new, _uid, f.path,
    replace(
      CASE
        WHEN _url IS NULL THEN f.content
        WHEN f.path = 'src/lib/supabase.ts' AND position(_url IN f.content) > 0 THEN _unconnected_client
        WHEN f.path ~ '^\.env(\.[A-Za-z0-9_.-]+)?$' THEN coalesce((
          SELECT string_agg(l.line, E'\n' ORDER BY l.ord)
          FROM regexp_split_to_table(f.content, E'\n') WITH ORDINALITY AS l(line, ord)
          WHERE position(_url IN l.line) = 0 AND (_key IS NULL OR position(_key IN l.line) = 0)
        ), '')
        ELSE
          CASE WHEN _key IS NULL THEN replace(f.content, _url, 'https://not-connected.invalid')
               ELSE replace(replace(f.content, _url, 'https://not-connected.invalid'), _key, 'not-connected') END
      END,
      _source::text, _new::text)
  FROM public.project_files f
  WHERE f.project_id = _source AND f.user_id = _uid;

  RETURN _new;
END;
$$;

REVOKE ALL ON FUNCTION public.duplicate_project(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.duplicate_project(uuid, text, text) TO authenticated, service_role;