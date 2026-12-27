CREATE OR REPLACE FUNCTION public.reserve_project_active_trade(_project_id uuid, _account_id uuid, _notional numeric, _daily_limit numeric, _every_min integer, _now_ms bigint, _side text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE old jsonb; day text; spent numeric; last_at bigint;
BEGIN
 IF _notional IS NULL OR _notional < 1 OR _notional > 1000 OR _daily_limit IS NULL OR _daily_limit < _notional OR _daily_limit > 100000 OR _every_min IS NULL OR _every_min < 1 OR _every_min > 1440 OR _now_ms IS NULL OR _now_ms <= 0 OR _side IS NULL OR _side NOT IN ('buy','sell') THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('active-trade:' || _project_id::text || ':' || _account_id::text, 0));
 SELECT config_value::jsonb INTO old FROM public.project_fn_config WHERE project_id=_project_id AND account_id=_account_id AND config_key='active_trade_state' FOR UPDATE;
 day := to_char(to_timestamp(_now_ms::numeric/1000) AT TIME ZONE 'UTC','YYYY-MM-DD');
 last_at := COALESCE((old->>'last_at')::bigint,0);
 spent := CASE WHEN old->>'day'=day THEN COALESCE((old->>'spent')::numeric,0) ELSE 0 END;
 IF spent < 0 OR _now_ms-last_at < _every_min::bigint*60000-5000 OR spent+_notional > _daily_limit THEN RETURN false; END IF;
 INSERT INTO public.project_fn_config(project_id,account_id,config_key,config_value,updated_at) VALUES(_project_id,_account_id,'active_trade_state',jsonb_build_object('day',day,'spent',spent+_notional,'last_at',_now_ms,'last_side',_side)::text,now()) ON CONFLICT(project_id,account_id,config_key) DO UPDATE SET config_value=EXCLUDED.config_value,updated_at=EXCLUDED.updated_at;
 RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_project_active_trade(uuid,uuid,numeric,numeric,integer,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_project_active_trade(uuid,uuid,numeric,numeric,integer,bigint,text) TO service_role;