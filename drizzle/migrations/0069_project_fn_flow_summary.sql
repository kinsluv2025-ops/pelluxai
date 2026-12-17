CREATE OR REPLACE FUNCTION public.project_fn_flow_summary(_project_id uuid, _account_id uuid, _hours integer DEFAULT 24)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO 'public'
AS $fn$
  WITH s AS (
    SELECT kind, data
    FROM public.project_fn_stats
    WHERE project_id = _project_id AND account_id = _account_id
      AND created_at >= now() - make_interval(hours => GREATEST(1, LEAST(_hours, 720)))
  ), o AS (
    SELECT r
    FROM s
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(s.data->'results') = 'array' THEN s.data->'results' ELSE '[]'::jsonb END
    ) r
    WHERE s.kind = 'tick' AND r ? 'type' AND COALESCE(r->>'dryRun', 'false') <> 'true'
  )
  SELECT jsonb_build_object(
    'checks_ok', (SELECT count(*) FROM s WHERE kind = 'check' AND data->>'ok' = 'true'),
    'checks_failed', (SELECT count(*) FROM s WHERE kind = 'check' AND COALESCE(data->>'ok', 'false') <> 'true'),
    'starts', (SELECT count(*) FROM s WHERE kind = 'start'),
    'stops', (SELECT count(*) FROM s WHERE kind = 'stop'),
    'runs', (SELECT count(*) FROM s WHERE kind = 'tick'),
    'orders_accepted', (SELECT count(*) FROM o WHERE r->>'ok' = 'true'),
    'orders_rejected', (SELECT count(*) FROM o WHERE COALESCE(r->>'ok', 'false') <> 'true'),
    'orders_cancelled', (SELECT COALESCE(sum((data#>>'{cleanup,cancelled}')::numeric), 0) FROM s WHERE kind IN ('tick', 'cleanup') AND data#>>'{cleanup,cancelled}' ~ '^[0-9]+$'),
    'cancel_failed', (SELECT COALESCE(sum((data#>>'{cleanup,failed}')::numeric), 0) FROM s WHERE kind IN ('tick', 'cleanup') AND data#>>'{cleanup,failed}' ~ '^[0-9]+$'),
    'orders_closed', (SELECT COALESCE(sum((data#>>'{cleanup,closed}')::numeric), 0) FROM s WHERE kind IN ('tick', 'cleanup') AND data#>>'{cleanup,closed}' ~ '^[0-9]+$'),
    'reasons', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('reason', t.reason, 'count', t.n) ORDER BY t.n DESC), '[]'::jsonb)
      FROM (
        SELECT COALESCE(NULLIF(r->>'msg', ''), 'LBank error ' || COALESCE(NULLIF(r->>'code', ''), 'unknown')) AS reason, count(*) AS n
        FROM o WHERE COALESCE(r->>'ok', 'false') <> 'true'
        GROUP BY 1 ORDER BY 2 DESC LIMIT 5
      ) t
    )
  );
$fn$;

REVOKE ALL ON FUNCTION public.project_fn_flow_summary(uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.project_fn_flow_summary(uuid, uuid, integer) TO service_role;