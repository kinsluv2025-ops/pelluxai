ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS credit_carry numeric(6,2) NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.spend_credits_frac(_user_id uuid, _amount numeric, _allow_free boolean DEFAULT true)
 RETURNS TABLE(ok boolean, daily_credits integer, purchased_credits integer, carry numeric)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_daily integer; v_purchased integer; v_reset date; v_carry numeric; v_allowance integer;
  v_need numeric; v_whole integer; v_from_free integer := 0; v_from_paid integer;
BEGIN
  SELECT p.daily_credits, p.purchased_credits, p.daily_credits_reset_on, p.credit_carry
    INTO v_daily, v_purchased, v_reset, v_carry FROM public.profiles p WHERE p.id = _user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN QUERY SELECT false, 0, 0, 0::numeric; RETURN; END IF;
  IF v_reset < current_date THEN
    SELECT COALESCE(NULLIF(s.data->>'dailyFreeCredits','')::integer, 15)
      INTO v_allowance FROM public.pricing_settings s WHERE s.id = 1;
    v_daily := COALESCE(v_allowance, 15); v_reset := current_date;
  END IF;
  IF _amount > 0 THEN
    IF _amount <= v_carry THEN
      v_carry := v_carry - _amount;
    ELSE
      v_need := _amount - v_carry;
      v_whole := ceil(v_need)::integer;
      IF _allow_free THEN v_from_free := LEAST(v_daily, v_whole); END IF;
      v_from_paid := v_whole - v_from_free;
      IF v_from_paid > v_purchased THEN
        UPDATE public.profiles SET daily_credits = v_daily, daily_credits_reset_on = v_reset WHERE id = _user_id;
        RETURN QUERY SELECT false, v_daily, v_purchased, v_carry; RETURN;
      END IF;
      v_daily := v_daily - v_from_free; v_purchased := v_purchased - v_from_paid;
      v_carry := v_whole - v_need;
    END IF;
  END IF;
  UPDATE public.profiles SET daily_credits = v_daily, purchased_credits = v_purchased,
    daily_credits_reset_on = v_reset, credit_carry = v_carry WHERE id = _user_id;
  RETURN QUERY SELECT true, v_daily, v_purchased, v_carry;
END;
$function$;

CREATE OR REPLACE FUNCTION public.grant_credits_frac(_user_id uuid, _amount numeric)
 RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_carry numeric; v_whole integer;
BEGIN
  SELECT credit_carry + _amount INTO v_carry FROM public.profiles WHERE id = _user_id FOR UPDATE;
  IF v_carry IS NULL THEN RETURN NULL; END IF;
  v_whole := floor(v_carry)::integer;
  UPDATE public.profiles SET purchased_credits = purchased_credits + v_whole, credit_carry = v_carry - v_whole
    WHERE id = _user_id;
  RETURN v_carry - v_whole;
END;
$function$;

REVOKE ALL ON FUNCTION public.spend_credits_frac(uuid, numeric, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.grant_credits_frac(uuid, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.spend_credits_frac(uuid, numeric, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.grant_credits_frac(uuid, numeric) TO service_role;