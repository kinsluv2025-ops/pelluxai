ALTER TABLE public.provider_credentials
  DROP CONSTRAINT IF EXISTS provider_credentials_kind_check;

ALTER TABLE public.provider_credentials
  ADD CONSTRAINT provider_credentials_kind_check
  CHECK (kind IN (
    'text',
    'image',
    'video',
    'sandbox',
    'openai',
    'gemini',
    'stripe',
    'stripe_webhook',
    'stripe_publishable',
    'payment_button_id'
  ));