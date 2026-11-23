CREATE TABLE public.private_video_sources (
  generation_id uuid PRIMARY KEY REFERENCES public.generations(id) ON DELETE CASCADE,
  source_url text NOT NULL
);
GRANT ALL ON public.private_video_sources TO service_role;
REVOKE ALL ON public.private_video_sources FROM anon, authenticated;
ALTER TABLE public.private_video_sources ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.protect_video_source() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.type = 'video' AND NEW.output_url LIKE 'https://%' THEN
    INSERT INTO public.private_video_sources (generation_id, source_url)
    VALUES (NEW.id, NEW.output_url)
    ON CONFLICT (generation_id) DO UPDATE SET source_url = EXCLUDED.source_url;
    NEW.output_url := '/api/public/video/' || NEW.id::text;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.protect_video_source() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER protect_video_source BEFORE INSERT OR UPDATE OF output_url ON public.generations
FOR EACH ROW EXECUTE FUNCTION public.protect_video_source();

INSERT INTO public.private_video_sources (generation_id, source_url)
SELECT id, output_url FROM public.generations WHERE type = 'video' AND output_url LIKE 'https://%'
ON CONFLICT (generation_id) DO NOTHING;
UPDATE public.generations SET output_url = '/api/public/video/' || id::text
WHERE type = 'video' AND output_url LIKE 'https://%';