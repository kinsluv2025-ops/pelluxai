CREATE TABLE public.vibesave_install_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event text NOT NULL,
  guide text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.vibesave_install_events ENABLE ROW LEVEL SECURITY;
CREATE INDEX vibesave_install_events_created_idx ON public.vibesave_install_events (created_at DESC);