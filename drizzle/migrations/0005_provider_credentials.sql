CREATE TABLE public.provider_credentials (
  kind text PRIMARY KEY CHECK (kind IN ('text','image','video','sandbox')),
  api_key text NOT NULL,
  base_url text,
  last_four text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

-- Secret material: no API-role access at all. Only server code using the
-- service role may read or write these rows.
REVOKE ALL ON public.provider_credentials FROM anon, authenticated;
GRANT ALL ON public.provider_credentials TO service_role;

ALTER TABLE public.provider_credentials ENABLE ROW LEVEL SECURITY;

CREATE POLICY "no api role access to provider credentials"
ON public.provider_credentials
FOR ALL
TO anon, authenticated
USING (false)
WITH CHECK (false);