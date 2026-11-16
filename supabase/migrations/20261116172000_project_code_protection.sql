CREATE TABLE public.project_code_protection (
  project_id uuid PRIMARY KEY,
  user_id uuid NOT NULL,
  hide_code boolean NOT NULL DEFAULT true,
  block_copy boolean NOT NULL DEFAULT true,
  obfuscate_publish boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.project_code_protection TO anon, authenticated;
GRANT ALL ON public.project_code_protection TO service_role;
ALTER TABLE public.project_code_protection ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read code protection" ON public.project_code_protection
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Public reads block_copy flags" ON public.project_code_protection
  FOR SELECT TO anon USING (true);
