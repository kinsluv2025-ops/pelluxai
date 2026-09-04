-- 1. Lock down SECURITY DEFINER functions so API roles cannot execute them.
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM anon;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM service_role;

REVOKE ALL ON FUNCTION extensions.has_role(uuid, public.app_role) FROM PUBLIC;
REVOKE ALL ON FUNCTION extensions.has_role(uuid, public.app_role) FROM anon;
REVOKE ALL ON FUNCTION extensions.is_admin(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION extensions.is_admin(uuid) FROM anon;
-- RLS policies evaluate these as the calling role, so signed-in users keep EXECUTE.
GRANT EXECUTE ON FUNCTION extensions.has_role(uuid, public.app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION extensions.is_admin(uuid) TO authenticated;

-- 2. Re-assert the admin check is strictly backed by user_roles (non-spoofable).
CREATE OR REPLACE FUNCTION extensions.is_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  select _user_id is not null and exists (
    select 1 from public.user_roles
    where user_id = _user_id
      and role in ('SUPER_ADMIN'::public.app_role, 'ADMIN'::public.app_role)
  )
$$;
REVOKE ALL ON FUNCTION extensions.is_admin(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION extensions.is_admin(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION extensions.is_admin(uuid) TO authenticated;

-- 3. Role management is server-side only: no client role writes at all.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.user_roles FROM authenticated;
REVOKE ALL ON public.user_roles FROM anon;
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;

DROP POLICY IF EXISTS "no client role inserts" ON public.user_roles;
DROP POLICY IF EXISTS "no client role updates" ON public.user_roles;
DROP POLICY IF EXISTS "no client role deletes" ON public.user_roles;
CREATE POLICY "no client role inserts" ON public.user_roles
  FOR INSERT TO authenticated, anon WITH CHECK (false);
CREATE POLICY "no client role updates" ON public.user_roles
  FOR UPDATE TO authenticated, anon USING (false) WITH CHECK (false);
CREATE POLICY "no client role deletes" ON public.user_roles
  FOR DELETE TO authenticated, anon USING (false);

-- 4. Enforce account suspension at the database layer.
CREATE OR REPLACE FUNCTION extensions.is_suspended(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  select coalesce((select p.suspended from public.profiles p where p.id = _user_id), false)
$$;
REVOKE ALL ON FUNCTION extensions.is_suspended(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION extensions.is_suspended(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION extensions.is_suspended(uuid) TO authenticated;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'conversations','messages','generations','projects','project_files',
    'project_versions','project_version_files','api_usage'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "suspended accounts blocked" ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY "suspended accounts blocked" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (NOT extensions.is_suspended(auth.uid())) WITH CHECK (NOT extensions.is_suspended(auth.uid()))',
      t
    );
  END LOOP;
END $$;