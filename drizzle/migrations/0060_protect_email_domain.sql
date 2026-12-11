CREATE OR REPLACE FUNCTION public.protect_project_email_domain() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user IN ('service_role','postgres','supabase_admin') THEN RETURN NEW; END IF;
  NEW.email_domain := OLD.email_domain;
  NEW.email_domain_verified := OLD.email_domain_verified;
  RETURN NEW;
END $$;
CREATE TRIGGER protect_project_email_domain BEFORE UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.protect_project_email_domain();
CREATE OR REPLACE FUNCTION public.protect_project_email_domain_insert() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user IN ('service_role','postgres','supabase_admin') THEN RETURN NEW; END IF;
  NEW.email_domain := NULL; NEW.email_domain_verified := false; RETURN NEW;
END $$;
CREATE TRIGGER protect_project_email_domain_insert BEFORE INSERT ON public.projects FOR EACH ROW EXECUTE FUNCTION public.protect_project_email_domain_insert();