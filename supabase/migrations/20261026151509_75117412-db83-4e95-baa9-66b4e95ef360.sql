CREATE TABLE public.project_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  email text,
  phone text,
  password_hash text,
  provider text NOT NULL DEFAULT 'email',
  display_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_sign_in_at timestamptz
);
CREATE UNIQUE INDEX project_accounts_email_uq ON public.project_accounts(project_id, lower(email)) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX project_accounts_phone_uq ON public.project_accounts(project_id, phone) WHERE phone IS NOT NULL;

CREATE TABLE public.project_sessions (
  token_hash text PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES public.project_accounts(id) ON DELETE CASCADE,
  project_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

GRANT ALL ON public.project_accounts TO service_role;
GRANT ALL ON public.project_sessions TO service_role;
GRANT SELECT ON public.project_accounts TO authenticated;
ALTER TABLE public.project_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owners read their project accounts" ON public.project_accounts FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.user_id = auth.uid()));