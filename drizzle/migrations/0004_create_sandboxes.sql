CREATE TABLE public.sandboxes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  provider text NOT NULL,
  external_id text,
  status text NOT NULL DEFAULT 'starting',
  preview_url text,
  logs text NOT NULL DEFAULT '',
  error text,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.sandboxes TO authenticated;
GRANT ALL ON public.sandboxes TO service_role;

ALTER TABLE public.sandboxes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own sandboxes" ON public.sandboxes
  FOR SELECT TO authenticated USING (auth.uid() = user_id OR extensions.is_admin(auth.uid()));

CREATE POLICY "suspended accounts blocked" ON public.sandboxes
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT extensions.is_suspended(auth.uid()))
  WITH CHECK (NOT extensions.is_suspended(auth.uid()));

CREATE INDEX sandboxes_project_idx ON public.sandboxes (project_id, created_at DESC);
CREATE INDEX sandboxes_user_idx ON public.sandboxes (user_id, created_at DESC);