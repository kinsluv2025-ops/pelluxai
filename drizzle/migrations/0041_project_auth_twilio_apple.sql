ALTER TABLE public.project_auth_settings
  ADD COLUMN IF NOT EXISTS twilio_account_sid text,
  ADD COLUMN IF NOT EXISTS twilio_auth_token text,
  ADD COLUMN IF NOT EXISTS twilio_from text,
  ADD COLUMN IF NOT EXISTS apple_services_id text,
  ADD COLUMN IF NOT EXISTS apple_team_id text,
  ADD COLUMN IF NOT EXISTS apple_key_id text,
  ADD COLUMN IF NOT EXISTS apple_private_key text;
ALTER TABLE public.project_accounts
  ADD COLUMN IF NOT EXISTS phone_verified boolean NOT NULL DEFAULT true;