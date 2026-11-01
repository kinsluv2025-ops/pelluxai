CREATE INDEX IF NOT EXISTS project_fn_stats_scope_time_idx ON public.project_fn_stats (project_id, account_id, kind, created_at DESC);

CREATE OR REPLACE FUNCTION public.project_fn_volume_hourly(_project_id uuid, _account_id uuid, _hours integer DEFAULT 24, _filled boolean DEFAULT false)
RETURNS TABLE (hour timestamptz, side text, qty numeric, notional numeric, trade_count bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT date_trunc('hour', s.created_at) AS hour,
         r->>'type' AS side,
         COALESCE(SUM(NULLIF(r->>'amount','')::numeric), 0) AS qty,
         COALESCE(SUM(NULLIF(r->>'amount','')::numeric * NULLIF(r->>'price','')::numeric), 0) AS notional,
         COUNT(*)::bigint AS trade_count
  FROM public.project_fn_stats s
  CROSS JOIN LATERAL jsonb_array_elements(COALESCE(s.data->'results','[]'::jsonb)) r
  WHERE s.project_id = _project_id AND s.account_id = _account_id AND s.kind = 'tick'
    AND s.created_at >= now() - make_interval(hours => GREATEST(1, LEAST(_hours, 720)))
    AND r ? 'type'
    AND (NOT _filled OR ((r->>'ok')::boolean IS TRUE AND COALESCE((r->>'dryRun')::boolean, false) = false))
  GROUP BY 1, 2
  ORDER BY 1;
$$;

REVOKE ALL ON FUNCTION public.project_fn_volume_hourly(uuid, uuid, integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.project_fn_volume_hourly(uuid, uuid, integer, boolean) TO service_role;