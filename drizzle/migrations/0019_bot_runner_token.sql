CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE TABLE IF NOT EXISTS public.bot_runner_token (id int PRIMARY KEY DEFAULT 1, token text NOT NULL DEFAULT encode(gen_random_bytes(32),'hex'), last_run_at timestamptz, last_summary jsonb);
GRANT ALL ON public.bot_runner_token TO service_role;
ALTER TABLE public.bot_runner_token ENABLE ROW LEVEL SECURITY;
INSERT INTO public.bot_runner_token (id) VALUES (1) ON CONFLICT DO NOTHING;