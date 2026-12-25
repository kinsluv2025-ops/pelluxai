DROP POLICY IF EXISTS "admins read conversations" ON public.conversations;
DROP POLICY IF EXISTS "admins read projects" ON public.projects;

DROP POLICY IF EXISTS "own usage" ON public.api_usage;
CREATE POLICY "own usage" ON public.api_usage FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "own profile" ON public.profiles;
CREATE POLICY "own profile" ON public.profiles FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS "read own roles" ON public.user_roles;
CREATE POLICY "read own roles" ON public.user_roles FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);