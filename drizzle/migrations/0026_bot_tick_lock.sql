CREATE TABLE public.project_fn_tick_lock (
  project_id uuid NOT NULL,
  account_id uuid NOT NULL,
  last_tick_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, account_id)
);
GRANT ALL ON public.project_fn_tick_lock TO service_role;
ALTER TABLE public.project_fn_tick_lock ENABLE ROW LEVEL SECURITY;
-- No policies: only server code (service role) may read or write.

-- Atomically claims the trading slot for one bot account. Returns true only for the first
-- caller within the window, so two runners can never place orders in the same minute.
CREATE OR REPLACE FUNCTION public.claim_bot_tick(_project_id uuid, _account_id uuid, _window_seconds integer DEFAULT 50)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE claimed boolean;
BEGIN
  INSERT INTO public.project_fn_tick_lock AS l (project_id, account_id, last_tick_at)
  VALUES (_project_id, _account_id, now())
  ON CONFLICT (project_id, account_id) DO UPDATE SET last_tick_at = now()
    WHERE l.last_tick_at < now() - make_interval(secs => _window_seconds)
  RETURNING true INTO claimed;
  RETURN coalesce(claimed, false);
END;
$$;
REVOKE ALL ON FUNCTION public.claim_bot_tick(uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_bot_tick(uuid, uuid, integer) TO service_role;