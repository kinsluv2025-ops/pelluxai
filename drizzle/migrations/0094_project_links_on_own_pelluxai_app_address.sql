CREATE OR REPLACE FUNCTION public.projects_runtime_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF current_user NOT IN ('service_role','postgres','supabase_admin') THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.supabase_url IS NOT NULL OR NEW.supabase_anon_key IS NOT NULL
         OR NEW.sandbox_id IS NOT NULL OR NEW.preview_url IS NOT NULL OR NEW.published_url IS NOT NULL
         OR NEW.custom_domain_verified IS TRUE THEN
        RAISE EXCEPTION 'Project runtime fields are set by the server only' USING ERRCODE = '42501';
      END IF;
    ELSE
      IF NEW.supabase_url IS DISTINCT FROM OLD.supabase_url
         OR NEW.supabase_anon_key IS DISTINCT FROM OLD.supabase_anon_key
         OR NEW.sandbox_id IS DISTINCT FROM OLD.sandbox_id
         OR NEW.preview_url IS DISTINCT FROM OLD.preview_url
         OR NEW.published_url IS DISTINCT FROM OLD.published_url
         OR NEW.user_id IS DISTINCT FROM OLD.user_id
         OR (NEW.custom_domain_verified IS TRUE AND OLD.custom_domain_verified IS NOT TRUE) THEN
        RAISE EXCEPTION 'Project runtime fields are set by the server only' USING ERRCODE = '42501';
      END IF;
      -- A changed address has not been checked: the earlier verification never carries over.
      IF lower(NEW.custom_domain) IS DISTINCT FROM lower(OLD.custom_domain) THEN
        NEW.custom_domain_verified := false;
      END IF;
    END IF;
  END IF;
  -- Each published project has its own address <link-name>.pelluxai.app (mirrors publishedAppUrl in site.ts);
  -- names kept for the platform, or not valid as an address, stay on pelluxai.app/p/<link-name>. Never pelluxai.com.
  NEW.published_url := CASE
    WHEN NEW.is_published IS NOT TRUE THEN NULL
    WHEN NEW.custom_domain IS NOT NULL AND NEW.custom_domain_verified THEN 'https://' || lower(NEW.custom_domain)
    WHEN NEW.published_slug IS NULL THEN NULL
    WHEN NEW.published_slug ~ '^[a-z0-9][a-z0-9-]{0,46}[a-z0-9]$'
         AND NEW.published_slug NOT IN ('www','api','app','admin','mail','docs')
      THEN 'https://' || NEW.published_slug || '.pelluxai.app'
    ELSE 'https://pelluxai.app/p/' || NEW.published_slug
  END;
  RETURN NEW;
END $function$;

-- Refresh the saved link of already published projects through the same rule; nothing else changes.
UPDATE public.projects SET published_slug = published_slug
WHERE is_published IS TRUE AND published_url LIKE 'https://pelluxai.app/p/%';