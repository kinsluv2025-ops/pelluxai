CREATE OR REPLACE FUNCTION public.spend_credits(_user_id uuid, _amount integer, _allow_free boolean DEFAULT true)
 RETURNS TABLE(ok boolean, daily_credits integer, purchased_credits integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_daily integer;
  v_purchased integer;
  v_reset date;
  v_from_free integer := 0;
  v_from_paid integer := 0;
  v_allowance integer;
BEGIN
  SELECT p.daily_credits, p.purchased_credits, p.daily_credits_reset_on
    INTO v_daily, v_purchased, v_reset
    FROM public.profiles p WHERE p.id = _user_id FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 0, 0;
    RETURN;
  END IF;

  IF v_reset < current_date THEN
    SELECT COALESCE(NULLIF(s.data->>'dailyFreeCredits','')::integer, 15)
      INTO v_allowance FROM public.pricing_settings s WHERE s.id = 1;
    v_daily := COALESCE(v_allowance, 15);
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
$function$;