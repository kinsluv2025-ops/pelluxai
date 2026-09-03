CREATE TABLE public.provider_settings (
  kind text PRIMARY KEY CHECK (kind IN ('text','image','video')),
  enabled boolean NOT NULL DEFAULT true,
  default_model text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

GRANT SELECT ON public.provider_settings TO authenticated;
GRANT ALL ON public.provider_settings TO service_role;

ALTER TABLE public.provider_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated can read provider settings"
ON public.provider_settings FOR SELECT TO authenticated USING (true);

INSERT INTO public.provider_settings (kind, enabled, default_model) VALUES
  ('text', true, 'google/gemini-2.5-flash'),
  ('image', true, 'google/gemini-2.5-flash-image'),
  ('video', true, 'google/veo-3.1-fast')
ON CONFLICT (kind) DO NOTHING;
