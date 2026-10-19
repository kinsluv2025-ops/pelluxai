REVOKE INSERT, UPDATE ON public.profiles FROM anon, authenticated;
GRANT INSERT (id, display_name, avatar_url, default_text_model, default_image_model, default_video_model) ON public.profiles TO authenticated;
GRANT UPDATE (display_name, avatar_url, default_text_model, default_image_model, default_video_model) ON public.profiles TO authenticated;