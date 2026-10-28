CREATE TABLE public.project_auth_settings (
  project_id uuid PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE,
  email_enabled boolean NOT NULL DEFAULT true,
  phone_enabled boolean NOT NULL DEFAULT true,
  google_enabled boolean NOT NULL DEFAULT true,
  apple_enabled boolean NOT NULL DEFAULT true,
  google_client_id text,
  google_client_secret text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.project_auth_settings TO service_role;
ALTER TABLE public.project_auth_settings ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.project_oauth_states (
  state_hash text PRIMARY KEY,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  nonce text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.project_oauth_states TO service_role;
ALTER TABLE public.project_oauth_states ENABLE ROW LEVEL SECURITY;