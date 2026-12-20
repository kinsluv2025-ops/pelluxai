DO $$
DECLARE def text;
BEGIN
  SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
   WHERE conrelid = 'public.provider_credentials'::regclass AND conname = 'provider_credentials_kind_check';
  IF def IS NULL THEN RAISE EXCEPTION 'kind check not found'; END IF;
  IF position('supabase_client_id' in def) = 0 THEN
    IF position('''namecheap_client_ip''::text]' in def) = 0 THEN RAISE EXCEPTION 'unexpected kind check shape'; END IF;
    def := replace(def, '''namecheap_client_ip''::text]', '''namecheap_client_ip''::text, ''supabase_client_id''::text, ''supabase_client_secret''::text]');
    ALTER TABLE public.provider_credentials DROP CONSTRAINT provider_credentials_kind_check;
    EXECUTE 'ALTER TABLE public.provider_credentials ADD CONSTRAINT provider_credentials_kind_check ' || def;
  END IF;
END $$;

CREATE TABLE public.supabase_connections (
  user_id uuid PRIMARY KEY,
  access_token text NOT NULL,
  refresh_token text,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.supabase_connections TO service_role;
ALTER TABLE public.supabase_connections ENABLE ROW LEVEL SECURITY;
CREATE POLICY "No direct client access" ON public.supabase_connections AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

CREATE TABLE public.supabase_oauth_states (
  state text PRIMARY KEY,
  user_id uuid NOT NULL,
  code_verifier text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.supabase_oauth_states TO service_role;
ALTER TABLE public.supabase_oauth_states ENABLE ROW LEVEL SECURITY;
CREATE POLICY "No direct client access" ON public.supabase_oauth_states AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);