ALTER TABLE public.project_build_runs ADD COLUMN IF NOT EXISTS live_text text NOT NULL DEFAULT '';
ALTER TABLE public.project_build_runs ADD COLUMN IF NOT EXISTS live_updated_at timestamptz;