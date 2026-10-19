ALTER TABLE public.provider_credentials DROP CONSTRAINT provider_credentials_kind_check;
ALTER TABLE public.provider_credentials ADD CONSTRAINT provider_credentials_kind_check CHECK (kind = ANY (ARRAY['text','image','video','sandbox','openai','gemini','stripe','stripe_webhook','stripe_publishable','payment_button_id','livekit_url','livekit_key','livekit_secret','github_client_id','github_client_secret']));

CREATE TABLE public.github_connections (
  user_id uuid PRIMARY KEY,
  login text NOT NULL,
  avatar_url text,
  access_token text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.github_connections TO service_role;
ALTER TABLE public.github_connections ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.github_oauth_states (
  state text PRIMARY KEY,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.github_oauth_states TO service_role;
ALTER TABLE public.github_oauth_states ENABLE ROW LEVEL SECURITY;