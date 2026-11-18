CREATE TABLE public.app_db_rules (
  project_id uuid NOT NULL,
  table_name text NOT NULL,
  read_rule text NOT NULL DEFAULT 'admin' CHECK (read_rule IN ('public','members','owner','admin')),
  write_rule text NOT NULL DEFAULT 'admin' CHECK (write_rule IN ('public','members','owner','admin')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, table_name)
);
GRANT ALL ON public.app_db_rules TO service_role;
ALTER TABLE public.app_db_rules ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.app_cron_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL,
  user_id uuid NOT NULL,
  name text NOT NULL,
  every_minutes int NOT NULL CHECK (every_minutes BETWEEN 1 AND 10080),
  kind text NOT NULL CHECK (kind IN ('sql','http')),
  target text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  next_run_at timestamptz NOT NULL DEFAULT now(),
  last_run_at timestamptz,
  last_status text,
  last_output text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX app_cron_jobs_due ON public.app_cron_jobs (next_run_at) WHERE active;
GRANT ALL ON public.app_cron_jobs TO service_role;
ALTER TABLE public.app_cron_jobs ENABLE ROW LEVEL SECURITY;