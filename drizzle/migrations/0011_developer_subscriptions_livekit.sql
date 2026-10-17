ALTER TABLE public.provider_credentials DROP CONSTRAINT IF EXISTS provider_credentials_kind_check;
ALTER TABLE public.provider_credentials ADD CONSTRAINT provider_credentials_kind_check
  CHECK (kind IN ('text','image','video','sandbox','openai','gemini','stripe','stripe_webhook','stripe_publishable','payment_button_id','livekit_url','livekit_key','livekit_secret'));

CREATE TABLE public.developer_subscriptions (
  user_id uuid PRIMARY KEY,
  plan text NOT NULL DEFAULT 'livekit_pro',
  status text NOT NULL DEFAULT 'pending',
  stripe_customer_id text,
  stripe_subscription_id text UNIQUE,
  current_period_end timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.developer_subscriptions TO authenticated;
GRANT ALL ON public.developer_subscriptions TO service_role;
ALTER TABLE public.developer_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own developer subscription" ON public.developer_subscriptions
  FOR SELECT TO authenticated USING (auth.uid() = user_id);