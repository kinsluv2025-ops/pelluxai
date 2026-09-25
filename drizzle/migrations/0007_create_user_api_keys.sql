CREATE TABLE public.user_api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  name text NOT NULL DEFAULT 'Developer key',
  key_prefix text NOT NULL,
  key_hash text NOT NULL,
  last_four text NOT NULL DEFAULT '',
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX user_api_keys_hash_idx ON public.user_api_keys (key_hash);
CREATE INDEX user_api_keys_user_idx ON public.user_api_keys (user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_api_keys TO authenticated;
GRANT ALL ON public.user_api_keys TO service_role;

ALTER TABLE public.user_api_keys ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own api keys" ON public.user_api_keys
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "suspended accounts blocked" ON public.user_api_keys
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT extensions.is_suspended(auth.uid()))
  WITH CHECK (NOT extensions.is_suspended(auth.uid()));
