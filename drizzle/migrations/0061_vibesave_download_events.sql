CREATE TABLE public.vibesave_download_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform text NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('success','failed','invalid')),
  reason text,
  signed_in boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX vibesave_download_events_created_idx ON public.vibesave_download_events (created_at DESC);
ALTER TABLE public.vibesave_download_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vibesave_download_events FROM anon, authenticated;