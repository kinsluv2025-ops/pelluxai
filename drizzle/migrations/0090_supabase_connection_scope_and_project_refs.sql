ALTER TABLE public.supabase_connections
  ADD COLUMN IF NOT EXISTS scope text,
  ADD COLUMN IF NOT EXISTS project_refs text[];
COMMENT ON COLUMN public.supabase_connections.project_refs IS 'Projects the account approved for this connection; NULL means no restriction was returned. Server-only.';