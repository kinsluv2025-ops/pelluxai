ALTER TABLE public.provider_credentials
  DROP CONSTRAINT IF EXISTS provider_credentials_kind_check;

ALTER TABLE public.provider_credentials
  ADD CONSTRAINT provider_credentials_kind_check
  CHECK (kind IN ('text','image','video','sandbox','openai','gemini'));

-- provider_settings is only read through server code using the service role.
-- Remove the blanket authenticated read so signed-in users can't enumerate it.
DROP POLICY IF EXISTS "Authenticated can read provider settings" ON public.provider_settings;

CREATE POLICY "admins read provider settings"
ON public.provider_settings
FOR SELECT
TO authenticated
USING (extensions.is_admin(auth.uid()));

REVOKE ALL ON public.provider_settings FROM anon;
GRANT SELECT ON public.provider_settings TO authenticated;
GRANT ALL ON public.provider_settings TO service_role;