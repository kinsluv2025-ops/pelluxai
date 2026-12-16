ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS supabase_url text,
  ADD COLUMN IF NOT EXISTS supabase_anon_key text,
  ADD COLUMN IF NOT EXISTS sandbox_id text,
  ADD COLUMN IF NOT EXISTS preview_url text,
  ADD COLUMN IF NOT EXISTS published_url text;

COMMENT ON COLUMN public.projects.supabase_anon_key IS 'Publishable (browser-safe) key only; copied from project_secrets by trigger. Never store a service key here.';

-- Server-owned fields: browsers cannot set them; published_url is always derived.
CREATE OR REPLACE FUNCTION public.projects_runtime_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF current_user NOT IN ('service_role','postgres','supabase_admin') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.supabase_url := NULL;
      NEW.supabase_anon_key := NULL;
      NEW.sandbox_id := NULL;
      NEW.preview_url := NULL;
    ELSE
      NEW.supabase_url := OLD.supabase_url;
      NEW.supabase_anon_key := OLD.supabase_anon_key;
      NEW.sandbox_id := OLD.sandbox_id;
      NEW.preview_url := OLD.preview_url;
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

DROP TRIGGER IF EXISTS projects_runtime_fields ON public.projects;
CREATE TRIGGER projects_runtime_fields
  BEFORE INSERT OR UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.projects_runtime_fields();

-- Mirror the saved cloud connection onto the project row.
CREATE OR REPLACE FUNCTION public.sync_project_backend_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.name = 'CLOUD_BACKEND_URL' THEN
      UPDATE public.projects SET supabase_url = NULL WHERE id = OLD.project_id;
    ELSIF OLD.name = 'CLOUD_BACKEND_ANON_KEY' THEN
      UPDATE public.projects SET supabase_anon_key = NULL WHERE id = OLD.project_id;
    END IF;
    RETURN OLD;
  END IF;
  IF NEW.name = 'CLOUD_BACKEND_URL' THEN
    UPDATE public.projects SET supabase_url = NEW.value WHERE id = NEW.project_id AND supabase_url IS DISTINCT FROM NEW.value;
  ELSIF NEW.name = 'CLOUD_BACKEND_ANON_KEY' THEN
    UPDATE public.projects SET supabase_anon_key = NEW.value WHERE id = NEW.project_id AND supabase_anon_key IS DISTINCT FROM NEW.value;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS sync_project_backend_fields ON public.project_secrets;
CREATE TRIGGER sync_project_backend_fields
  AFTER INSERT OR UPDATE OR DELETE ON public.project_secrets
  FOR EACH ROW EXECUTE FUNCTION public.sync_project_backend_fields();

-- Mirror the project's current sandbox onto the project row.
CREATE OR REPLACE FUNCTION public.sync_project_sandbox_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE public.projects SET sandbox_id = NULL, preview_url = NULL
      WHERE id = OLD.project_id AND sandbox_id IS NOT DISTINCT FROM OLD.external_id AND sandbox_id IS NOT NULL;
    RETURN OLD;
  END IF;
  IF NEW.status IN ('stopped','failed','expired') THEN
    UPDATE public.projects SET sandbox_id = NULL, preview_url = NULL
      WHERE id = NEW.project_id AND sandbox_id IS NOT NULL AND sandbox_id IS NOT DISTINCT FROM NEW.external_id;
  ELSIF NEW.external_id IS NOT NULL THEN
    UPDATE public.projects SET sandbox_id = NEW.external_id, preview_url = NEW.preview_url
      WHERE id = NEW.project_id
        AND (sandbox_id IS DISTINCT FROM NEW.external_id OR preview_url IS DISTINCT FROM NEW.preview_url);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS sync_project_sandbox_fields ON public.sandboxes;
CREATE TRIGGER sync_project_sandbox_fields
  AFTER INSERT OR UPDATE OR DELETE ON public.sandboxes
  FOR EACH ROW EXECUTE FUNCTION public.sync_project_sandbox_fields();

REVOKE EXECUTE ON FUNCTION public.projects_runtime_fields() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_project_backend_fields() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_project_sandbox_fields() FROM PUBLIC, anon, authenticated;

-- Backfill from what is already saved (also fills published_url through the trigger).
UPDATE public.projects p SET
  supabase_url = (SELECT s.value FROM public.project_secrets s WHERE s.project_id = p.id AND s.name = 'CLOUD_BACKEND_URL'),
  supabase_anon_key = (SELECT s.value FROM public.project_secrets s WHERE s.project_id = p.id AND s.name = 'CLOUD_BACKEND_ANON_KEY');