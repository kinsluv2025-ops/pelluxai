CREATE INDEX IF NOT EXISTS conversations_user_id_idx ON public.conversations (user_id);
CREATE INDEX IF NOT EXISTS projects_user_id_idx ON public.projects (user_id);
CREATE INDEX IF NOT EXISTS project_versions_user_id_idx ON public.project_versions (user_id);

CREATE POLICY "message belongs to own conversation" ON public.messages
  AS RESTRICTIVE FOR ALL
  USING (conversation_id IN (SELECT c.id FROM public.conversations c WHERE c.user_id = (SELECT auth.uid())))
  WITH CHECK (conversation_id IN (SELECT c.id FROM public.conversations c WHERE c.user_id = (SELECT auth.uid())));

CREATE POLICY "file belongs to own project" ON public.project_files
  AS RESTRICTIVE FOR ALL
  USING (project_id IN (SELECT p.id FROM public.projects p WHERE p.user_id = (SELECT auth.uid())))
  WITH CHECK (project_id IN (SELECT p.id FROM public.projects p WHERE p.user_id = (SELECT auth.uid())));

CREATE POLICY "version belongs to own project" ON public.project_versions
  AS RESTRICTIVE FOR ALL
  USING (project_id IN (SELECT p.id FROM public.projects p WHERE p.user_id = (SELECT auth.uid())))
  WITH CHECK (project_id IN (SELECT p.id FROM public.projects p WHERE p.user_id = (SELECT auth.uid())));

CREATE POLICY "version file belongs to own version" ON public.project_version_files
  AS RESTRICTIVE FOR ALL
  USING (version_id IN (SELECT v.id FROM public.project_versions v WHERE v.user_id = (SELECT auth.uid())))
  WITH CHECK (version_id IN (SELECT v.id FROM public.project_versions v WHERE v.user_id = (SELECT auth.uid())));