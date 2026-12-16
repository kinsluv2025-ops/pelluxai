-- Browsers may write only the listed project columns. Runtime mirrors, ownership and
-- sending-domain state are server-owned, so a direct write is refused instead of silently dropped.
REVOKE INSERT, UPDATE ON public.projects FROM PUBLIC, anon, authenticated;

GRANT INSERT (user_id, name, description, icon_url, logo_url, banner_url)
  ON public.projects TO authenticated;

GRANT UPDATE (
  name, description, updated_at,
  icon_url, logo_url, banner_url,
  is_published, published_slug, published_at,
  custom_domain, custom_domain_verified,
  in_marketplace, marketplace_category, marketplace_tags, marketplace_content,
  marketplace_listed_at, marketplace_price_cents, marketplace_currency, marketplace_contact
) ON public.projects TO authenticated;

GRANT ALL ON public.projects TO service_role;

-- Second line of defence: even a caller that somehow holds the column privilege cannot change them.
CREATE OR REPLACE FUNCTION public.projects_runtime_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF current_user NOT IN ('service_role','postgres','supabase_admin') THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.supabase_url IS NOT NULL OR NEW.supabase_anon_key IS NOT NULL
         OR NEW.sandbox_id IS NOT NULL OR NEW.preview_url IS NOT NULL OR NEW.published_url IS NOT NULL THEN
        RAISE EXCEPTION 'Project runtime fields are set by the server only' USING ERRCODE = '42501';
      END IF;
    ELSIF NEW.supabase_url IS DISTINCT FROM OLD.supabase_url
       OR NEW.supabase_anon_key IS DISTINCT FROM OLD.supabase_anon_key
       OR NEW.sandbox_id IS DISTINCT FROM OLD.sandbox_id
       OR NEW.preview_url IS DISTINCT FROM OLD.preview_url
       OR NEW.published_url IS DISTINCT FROM OLD.published_url
       OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'Project runtime fields are set by the server only' USING ERRCODE = '42501';
    END IF;
  END IF;
  NEW.published_url := CASE
    WHEN NEW.is_published IS NOT TRUE THEN NULL
    WHEN NEW.custom_domain IS NOT NULL AND NEW.custom_domain_verified THEN 'https://' || lower(NEW.custom_domain)
    WHEN NEW.published_slug IS NOT NULL THEN 'https://pelluxai.com/p/' || NEW.published_slug
    ELSE NULL
  END;
  RETURN NEW;
END $$;

REVOKE EXECUTE ON FUNCTION public.projects_runtime_fields() FROM PUBLIC, anon, authenticated;