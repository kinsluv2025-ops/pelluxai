CREATE TABLE public.project_bot_orders (
 project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
 account_id uuid NOT NULL REFERENCES public.project_accounts(id) ON DELETE CASCADE,
 symbol text NOT NULL, order_id text NOT NULL, side text NOT NULL CHECK(side IN ('buy','sell')),
 placed_at timestamptz NOT NULL,
 PRIMARY KEY(project_id, account_id, symbol, order_id)
);
CREATE INDEX project_bot_orders_account_idx ON public.project_bot_orders(account_id);
GRANT ALL ON public.project_bot_orders TO service_role;
REVOKE ALL ON public.project_bot_orders FROM anon, authenticated;
ALTER TABLE public.project_bot_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "No direct client access" ON public.project_bot_orders AS RESTRICTIVE FOR ALL TO anon, authenticated USING(false) WITH CHECK(false);
CREATE TABLE public.project_bot_fills (
 project_id uuid NOT NULL, account_id uuid NOT NULL, symbol text NOT NULL, order_id text NOT NULL,
 trade_id text NOT NULL, side text NOT NULL CHECK(side IN ('buy','sell')),
 qty numeric NOT NULL CHECK(qty > 0), notional numeric NOT NULL CHECK(notional > 0), filled_at timestamptz NOT NULL,
 PRIMARY KEY(project_id,account_id,symbol,trade_id),
 FOREIGN KEY(project_id,account_id,symbol,order_id) REFERENCES public.project_bot_orders(project_id,account_id,symbol,order_id) ON DELETE CASCADE
);
CREATE INDEX project_bot_fills_volume_idx ON public.project_bot_fills(project_id,account_id,filled_at);
CREATE INDEX project_bot_fills_order_idx ON public.project_bot_fills(project_id,account_id,symbol,order_id);
GRANT ALL ON public.project_bot_fills TO service_role;
REVOKE ALL ON public.project_bot_fills FROM anon, authenticated;
ALTER TABLE public.project_bot_fills ENABLE ROW LEVEL SECURITY;
CREATE POLICY "No direct client access" ON public.project_bot_fills AS RESTRICTIVE FOR ALL TO anon, authenticated USING(false) WITH CHECK(false);
CREATE FUNCTION public.project_fn_confirmed_volume(_project_id uuid, _account_id uuid, _hours integer DEFAULT 24)
RETURNS TABLE(hour timestamptz, side text, qty numeric, notional numeric, trade_count bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 SELECT date_trunc('hour',f.filled_at), f.side, SUM(f.qty), SUM(f.notional), COUNT(*)
 FROM public.project_bot_fills f
 WHERE f.project_id = _project_id AND f.account_id = _account_id
 AND f.filled_at >= now() - make_interval(hours => GREATEST(1,LEAST(_hours,720)))
 AND f.filled_at <= now()
 GROUP BY 1,2 ORDER BY 1;
$$;
REVOKE ALL ON FUNCTION public.project_fn_confirmed_volume(uuid,uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.project_fn_confirmed_volume(uuid,uuid,integer) TO service_role;