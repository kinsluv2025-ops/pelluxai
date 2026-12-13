CREATE TABLE public.vibesave_banner_displays (display_id uuid PRIMARY KEY, banner_id text NOT NULL CHECK (length(banner_id) BETWEEN 1 AND 80), placement text NOT NULL CHECK (placement IN ('home','results','download')), clicked boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.vibesave_banner_displays TO service_role;
ALTER TABLE public.vibesave_banner_displays ENABLE ROW LEVEL SECURITY;
CREATE INDEX vibesave_banner_displays_created_idx ON public.vibesave_banner_displays(created_at,banner_id);
CREATE FUNCTION public.vibesave_banner_stats(since_time timestamptz) RETURNS TABLE(banner_id text, impressions bigint, clicks bigint) LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$ SELECT banner_id,count(*),count(*) FILTER (WHERE clicked) FROM public.vibesave_banner_displays WHERE created_at >= since_time GROUP BY banner_id $$;
REVOKE ALL ON FUNCTION public.vibesave_banner_stats(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vibesave_banner_stats(timestamptz) TO service_role;