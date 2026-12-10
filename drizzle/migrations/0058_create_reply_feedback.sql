CREATE TABLE public.reply_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  reply_kind text NOT NULL DEFAULT 'chat',
  reply_key text NOT NULL,
  prompt text NOT NULL DEFAULT '',
  reply text NOT NULL DEFAULT '',
  rating text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reply_feedback_rating_chk CHECK (rating IN ('up','down')),
  CONSTRAINT reply_feedback_kind_chk CHECK (reply_kind IN ('chat','build')),
  CONSTRAINT reply_feedback_unique UNIQUE (user_id, reply_key)
);
CREATE INDEX reply_feedback_project_idx ON public.reply_feedback (project_id);
CREATE INDEX reply_feedback_created_idx ON public.reply_feedback (created_at DESC);
ALTER TABLE public.reply_feedback ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own feedback read" ON public.reply_feedback FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Own feedback insert" ON public.reply_feedback FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()) AND project_id IN (select id from public.projects where user_id = (select auth.uid())));
CREATE POLICY "Own feedback update" ON public.reply_feedback FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Own feedback delete" ON public.reply_feedback FOR DELETE TO authenticated USING (user_id = (select auth.uid()));