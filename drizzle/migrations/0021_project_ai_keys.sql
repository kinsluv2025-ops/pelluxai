CREATE TABLE IF NOT EXISTS public.project_ai_keys (
  project_id uuid PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE,
  lovable_api_key text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.project_ai_keys FROM anon, authenticated;
GRANT ALL ON public.project_ai_keys TO service_role;
ALTER TABLE public.project_ai_keys ENABLE ROW LEVEL SECURITY;