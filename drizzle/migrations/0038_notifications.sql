CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  kind text NOT NULL DEFAULT 'general',
  title text NOT NULL,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON public.notifications (user_id, created_at DESC);
GRANT SELECT, UPDATE, DELETE ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own notifications read" ON public.notifications FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "own notifications update" ON public.notifications FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "own notifications delete" ON public.notifications FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE TABLE public.notification_preferences (
  user_id uuid PRIMARY KEY,
  in_app boolean NOT NULL DEFAULT true,
  toasts boolean NOT NULL DEFAULT true,
  email_builds boolean NOT NULL DEFAULT true,
  email_publish boolean NOT NULL DEFAULT true,
  email_credits boolean NOT NULL DEFAULT true,
  email_security boolean NOT NULL DEFAULT true,
  email_product boolean NOT NULL DEFAULT false,
  notify_publish boolean NOT NULL DEFAULT true,
  notify_domains boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.notification_preferences TO authenticated;
GRANT ALL ON public.notification_preferences TO service_role;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own prefs read" ON public.notification_preferences FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "own prefs insert" ON public.notification_preferences FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "own prefs update" ON public.notification_preferences FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.notify_project_events()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.notification_preferences;
BEGIN
  SELECT * INTO p FROM public.notification_preferences WHERE user_id = NEW.user_id;
  IF p.user_id IS NOT NULL AND NOT p.in_app THEN RETURN NEW; END IF;
  IF NEW.is_published IS TRUE AND COALESCE(OLD.is_published, false) IS FALSE
     AND (p.user_id IS NULL OR p.notify_publish) THEN
    INSERT INTO public.notifications (user_id, kind, title, body, link)
    VALUES (NEW.user_id, 'publish', 'Project published', COALESCE(NEW.name, 'Your project') || ' is live.', '/projects/' || NEW.id);
  END IF;
  IF NEW.custom_domain_verified IS TRUE AND COALESCE(OLD.custom_domain_verified, false) IS FALSE
     AND (p.user_id IS NULL OR p.notify_domains) THEN
    INSERT INTO public.notifications (user_id, kind, title, body, link)
    VALUES (NEW.user_id, 'domain', 'Domain connected', COALESCE(NEW.custom_domain, 'Your domain') || ' now points to ' || COALESCE(NEW.name, 'your project') || '.', '/projects/' || NEW.id);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.notify_project_events() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER projects_notify_events AFTER UPDATE ON public.projects
FOR EACH ROW EXECUTE FUNCTION public.notify_project_events();