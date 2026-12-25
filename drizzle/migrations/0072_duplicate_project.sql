CREATE OR REPLACE FUNCTION public.duplicate_project(_source uuid, _name text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _src public.projects%ROWTYPE;
  _clean text := btrim(coalesce(_name, ''));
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

  -- Only descriptive fields are carried over; publishing, domains, listings and
  -- server-owned runtime fields keep their defaults on the copy.
  INSERT INTO public.projects (user_id, name, description, icon_url, logo_url, banner_url)
  VALUES (_uid, _clean, _src.description, _src.icon_url, _src.logo_url, _src.banner_url)
  RETURNING id INTO _new;

  -- Point any reference to the original project's ID at the copy, so the copy
  -- never signs in to, reads or writes the original project's accounts and data.
  INSERT INTO public.project_files (project_id, user_id, path, content)
  SELECT _new, _uid, f.path, replace(f.content, _source::text, _new::text)
  FROM public.project_files f
  WHERE f.project_id = _source AND f.user_id = _uid;

  RETURN _new;
END;
$$;

REVOKE ALL ON FUNCTION public.duplicate_project(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.duplicate_project(uuid, text) TO authenticated, service_role;