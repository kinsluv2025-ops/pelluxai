-- Rollback-only test: no live account, settings or exchange requests are touched.
DO $test$
DECLARE p uuid := 'ffffffff-0000-0000-0000-000000000001'; a uuid := 'ffffffff-0000-0000-0000-000000000002'; n bigint := 1798416000000; v jsonb;
BEGIN
 IF EXISTS(SELECT 1 FROM public.project_fn_config WHERE project_id=p) THEN RAISE EXCEPTION 'Test scope already exists'; END IF;
 BEGIN
  IF NOT public.reserve_project_active_trade(p,a,5,10,5,n,'buy') THEN RAISE EXCEPTION 'First trade refused'; END IF;
  IF public.reserve_project_active_trade(p,a,5,10,5,n+60000,'sell') THEN RAISE EXCEPTION 'Wait was bypassed'; END IF;
  IF NOT public.reserve_project_active_trade(p,a,5,10,5,n+300000,'sell') THEN RAISE EXCEPTION 'Second trade refused'; END IF;
  IF public.reserve_project_active_trade(p,a,1,10,5,n+600000,'buy') THEN RAISE EXCEPTION 'Daily cap was bypassed'; END IF;
  IF NOT public.reserve_project_active_trade(p,a,5,10,5,n+86400000,'buy') THEN RAISE EXCEPTION 'Next UTC day did not reset'; END IF;
  SELECT config_value::jsonb INTO v FROM public.project_fn_config WHERE project_id=p AND account_id=a AND config_key='active_trade_state';
  IF (v->>'spent')::numeric<>5 OR v->>'last_side'<>'buy' THEN RAISE EXCEPTION 'Wrong stored spend or side'; END IF;
  IF has_function_privilege('authenticated','public.reserve_project_active_trade(uuid,uuid,numeric,numeric,integer,bigint,text)','EXECUTE') OR has_function_privilege('anon','public.reserve_project_active_trade(uuid,uuid,numeric,numeric,integer,bigint,text)','EXECUTE') THEN RAISE EXCEPTION 'Browser role can reserve trades'; END IF;
  IF NOT public.reserve_project_active_trade_seconds(p,a,5,250000,30,n+86430000,'sell') THEN RAISE EXCEPTION 'Large daily budget or seconds refused'; END IF;
  IF public.reserve_project_active_trade_seconds(p,a,5,250000,30,n+86459000,'buy') THEN RAISE EXCEPTION 'Seconds interval bypassed'; END IF;
  IF NOT public.reserve_project_active_trade_seconds(p,a,5,250000,30,n+86460000,'buy') THEN RAISE EXCEPTION 'Exact seconds interval refused'; END IF;
  IF public.reserve_project_active_trade_seconds(p,a,5,15,30,n+86490000,'sell') THEN RAISE EXCEPTION 'Combined spend exceeded'; END IF;
  IF public.reserve_project_active_trade_seconds(p,a,5,'Infinity'::numeric,30,n+86490000,'sell') THEN RAISE EXCEPTION 'Non-finite cap allowed'; END IF;
  IF has_function_privilege('authenticated','public.reserve_project_active_trade_seconds(uuid,uuid,numeric,numeric,integer,bigint,text)','EXECUTE') OR has_function_privilege('anon','public.reserve_project_active_trade_seconds(uuid,uuid,numeric,numeric,integer,bigint,text)','EXECUTE') THEN RAISE EXCEPTION 'Browser role can reserve seconds trades'; END IF;
  RAISE EXCEPTION USING ERRCODE='P9999',MESSAGE='rollback test passed';
 EXCEPTION WHEN SQLSTATE 'P9999' THEN NULL;
 END;
 IF EXISTS(SELECT 1 FROM public.project_fn_config WHERE project_id=p) THEN RAISE EXCEPTION 'Test rows left behind'; END IF;
END;
$test$;
