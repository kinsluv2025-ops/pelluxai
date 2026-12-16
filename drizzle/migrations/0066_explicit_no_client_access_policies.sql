DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'app_cron_jobs','app_databases','app_db_migrations','app_db_rules','app_mailbox_messages','app_mailboxes',
    'bot_cron_key','bot_runner_token','domain_listings','domain_offers','domain_order_items','domain_orders',
    'domain_transfer_requests','free_fix_usage','github_connections','github_oauth_states','pricing_settings',
    'private_video_sources','project_ai_keys','project_app_rows','project_auth_settings','project_build_runs',
    'project_email_codes','project_fn_config','project_fn_stats','project_fn_tick_lock','project_oauth_states',
    'project_secrets','project_sessions','site_visits','vibesave_banner_displays','vibesave_download_events',
    'vibesave_install_events'
  ] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND policyname = 'No direct client access') THEN
      EXECUTE format('CREATE POLICY "No direct client access" ON public.%I AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)', t);
    END IF;
  END LOOP;
END $$;