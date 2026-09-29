-- 1. Credit balances on profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS daily_credits integer NOT NULL DEFAULT 15,
  ADD COLUMN IF NOT EXISTS purchased_credits integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS daily_credits_reset_on date NOT NULL DEFAULT current_date;

-- 2. Purchases ledger
CREATE TABLE IF NOT EXISTS public.credit_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  pack_id text NOT NULL,
  credits integer NOT NULL,
  amount_cents integer NOT NULL,
  currency text NOT NULL DEFAULT 'usd',
  status text NOT NULL DEFAULT 'pending',
  stripe_session_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

GRANT SELECT ON public.credit_purchases TO authenticated;
GRANT ALL ON public.credit_purchases TO service_role;

ALTER TABLE public.credit_purchases ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own purchases" ON public.credit_purchases
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR extensions.is_admin(auth.uid()));

CREATE POLICY "no client purchase inserts" ON public.credit_purchases
  FOR INSERT TO anon, authenticated WITH CHECK (false);
CREATE POLICY "no client purchase updates" ON public.credit_purchases
  FOR UPDATE TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY "no client purchase deletes" ON public.credit_purchases
  FOR DELETE TO anon, authenticated USING (false);

CREATE INDEX IF NOT EXISTS credit_purchases_user_idx ON public.credit_purchases (user_id, created_at DESC);

-- 3. Stripe credential slots
ALTER TABLE public.provider_credentials DROP CONSTRAINT IF EXISTS provider_credentials_kind_check;
ALTER TABLE public.provider_credentials ADD CONSTRAINT provider_credentials_kind_check
  CHECK (kind IN ('text','image','video','sandbox','openai','gemini','stripe','stripe_webhook','stripe_publishable'));

-- 4. Daily reset + spend, atomic
CREATE OR REPLACE FUNCTION public.spend_credits(
  _user_id uuid,
  _amount integer,
  _allow_free boolean DEFAULT true
)
RETURNS TABLE (ok boolean, daily_credits integer, purchased_credits integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_daily integer;
  v_purchased integer;
  v_reset date;
  v_from_free integer := 0;
  v_from_paid integer := 0;
BEGIN
  SELECT p.daily_credits, p.purchased_credits, p.daily_credits_reset_on
    INTO v_daily, v_purchased, v_reset
    FROM public.profiles p WHERE p.id = _user_id FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 0, 0;
    RETURN;
  END IF;

  IF v_reset < current_date THEN
    v_daily := 15;
    v_reset := current_date;
  END IF;

  IF _amount > 0 THEN
    IF _allow_free THEN
      v_from_free := LEAST(v_daily, _amount);
    END IF;
    v_from_paid := _amount - v_from_free;

    IF v_from_paid > v_purchased THEN
      UPDATE public.profiles
        SET daily_credits = v_daily, daily_credits_reset_on = v_reset
        WHERE id = _user_id;
      RETURN QUERY SELECT false, v_daily, v_purchased;
      RETURN;
    END IF;

    v_daily := v_daily - v_from_free;
    v_purchased := v_purchased - v_from_paid;
  END IF;

  UPDATE public.profiles
    SET daily_credits = v_daily,
        purchased_credits = v_purchased,
        daily_credits_reset_on = v_reset
    WHERE id = _user_id;

  RETURN QUERY SELECT true, v_daily, v_purchased;
END;
$$;

CREATE OR REPLACE FUNCTION public.grant_credits(_user_id uuid, _amount integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_total integer;
BEGIN
  UPDATE public.profiles
    SET purchased_credits = purchased_credits + _amount
    WHERE id = _user_id
    RETURNING purchased_credits INTO v_total;
  RETURN COALESCE(v_total, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.spend_credits(uuid, integer, boolean) FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.grant_credits(uuid, integer) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.spend_credits(uuid, integer, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.grant_credits(uuid, integer) TO service_role;