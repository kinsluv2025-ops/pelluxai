ALTER TABLE public.supabase_oauth_states ADD COLUMN IF NOT EXISTS project_id uuid;
ALTER TABLE public.supabase_connections ADD COLUMN IF NOT EXISTS pending_project_id uuid;
COMMENT ON COLUMN public.supabase_connections.pending_project_id IS 'Pellux project the account started Connect Supabase from; ownership is re-checked on every use. Server-only.';