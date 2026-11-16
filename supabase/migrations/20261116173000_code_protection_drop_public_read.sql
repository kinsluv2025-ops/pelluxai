DROP POLICY IF EXISTS "Public reads block_copy flags" ON public.project_code_protection;
REVOKE ALL ON public.project_code_protection FROM anon;
