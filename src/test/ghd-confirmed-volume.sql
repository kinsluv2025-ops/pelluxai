-- Synthetic records live only inside this rolled-back transaction. No exchange requests.
BEGIN;
DO $$
DECLARE p uuid := '251ad423-3c6b-4c0d-9bb1-20a19ad38453'; a uuid; total numeric; n bigint; before_total numeric; before_count bigint;
BEGIN
 SELECT id INTO STRICT a FROM public.project_accounts WHERE project_id=p LIMIT 1;
 SELECT COALESCE(SUM(notional),0),COALESCE(SUM(trade_count),0) INTO before_total,before_count FROM public.project_fn_confirmed_volume(p,a,24);
 INSERT INTO public.project_bot_orders(project_id,account_id,symbol,order_id,side,placed_at) VALUES
 (p,a,'ghd_usdt','volume-test-buy','buy',now()),(p,a,'ghd_usdt','volume-test-sell','sell',now());
 INSERT INTO public.project_bot_fills(project_id,account_id,symbol,order_id,trade_id,side,qty,notional,filled_at) VALUES
 (p,a,'ghd_usdt','volume-test-buy','volume-test-fill-buy','buy',2000000,1.92,now()-interval '1 minute'),
 (p,a,'ghd_usdt','volume-test-sell','volume-test-fill-sell','sell',1000000,0.96,now()-interval '1 minute');
 INSERT INTO public.project_bot_fills(project_id,account_id,symbol,order_id,trade_id,side,qty,notional,filled_at) VALUES
 (p,a,'ghd_usdt','volume-test-buy','volume-test-fill-buy','buy',2000000,1.92,now()-interval '1 minute') ON CONFLICT DO NOTHING;
 SELECT SUM(notional),SUM(trade_count) INTO total,n FROM public.project_fn_confirmed_volume(p,a,24);
 IF (total-before_total) IS DISTINCT FROM 2.88 OR (n-before_count) IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Incorrect confirmed fill totals or duplicate count'; END IF;
 SELECT COUNT(*) INTO n FROM public.project_fn_confirmed_volume(p,'00000000-0000-0000-0000-000000000099',24);
 IF n <> 0 THEN RAISE EXCEPTION 'Another account can see fills'; END IF;
 IF has_table_privilege('anon','public.project_bot_fills','SELECT') OR has_table_privilege('authenticated','public.project_bot_fills','INSERT') THEN RAISE EXCEPTION 'Direct browser fill access'; END IF;
 IF has_function_privilege('authenticated','public.project_fn_confirmed_volume(uuid,uuid,integer)','EXECUTE') THEN RAISE EXCEPTION 'Direct aggregate access'; END IF;
END $$;
ROLLBACK;
