CREATE TABLE public.project_app_rows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL,
  tbl text NOT NULL,
  owner uuid,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX project_app_rows_lookup ON public.project_app_rows (project_id, tbl, created_at DESC);
GRANT ALL ON public.project_app_rows TO service_role;
ALTER TABLE public.project_app_rows ENABLE ROW LEVEL SECURITY;