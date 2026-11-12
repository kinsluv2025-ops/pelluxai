CREATE TABLE public.free_fix_usage (
  user_id uuid NOT NULL,
  day date NOT NULL DEFAULT (now() AT TIME ZONE 'utc')::date,
  used integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
GRANT ALL ON public.free_fix_usage TO service_role;
ALTER TABLE public.free_fix_usage ENABLE ROW LEVEL SECURITY;
-- No policies: only server code (service role) may read or write.

-- Atomically takes one free error fix for today. Returns true while the user is under the daily limit.
CREATE OR REPLACE FUNCTION public.claim_free_fix(_user_id uuid, _limit integer)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE claimed boolean;
BEGIN
  INSERT INTO public.free_fix_usage AS u (user_id, day, used)
  VALUES (_user_id, (now() AT TIME ZONE 'utc')::date, 1)
  ON CONFLICT (user_id, day) DO UPDATE SET used = u.used + 1
    WHERE u.used < _limit
  RETURNING true INTO claimed;
  RETURN coalesce(claimed, false) AND _limit > 0;
END;
$$;

-- Gives back a free fix when the AI could not finish.
CREATE OR REPLACE FUNCTION public.release_free_fix(_user_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.free_fix_usage SET used = greatest(used - 1, 0)
  WHERE user_id = _user_id AND day = (now() AT TIME ZONE 'utc')::date;
$$;

REVOKE ALL ON FUNCTION public.claim_free_fix(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_free_fix(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_free_fix(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_free_fix(uuid) TO service_role;