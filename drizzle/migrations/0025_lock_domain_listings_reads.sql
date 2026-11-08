DROP POLICY IF EXISTS "Public domain catalog" ON public.domain_listings;
REVOKE SELECT ON public.domain_listings FROM anon, authenticated;
GRANT ALL ON public.domain_listings TO service_role;