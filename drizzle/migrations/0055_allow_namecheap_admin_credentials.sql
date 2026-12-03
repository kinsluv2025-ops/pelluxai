ALTER TABLE public.provider_credentials DROP CONSTRAINT provider_credentials_kind_check;
ALTER TABLE public.provider_credentials ADD CONSTRAINT provider_credentials_kind_check CHECK (kind = ANY (ARRAY['text','image','video','sandbox','openai','gemini','stripe','stripe_webhook','stripe_publishable','payment_button_id','livekit_url','livekit_key','livekit_secret','github_client_id','github_client_secret','grok','anthropic','lovable','resend','elevenlabs','storage_endpoint','storage_bucket','storage_access_key','storage_secret_key','daytona','fly_token','fly_app','cloudflare_saas','namecheap_api_user','namecheap_api_key','namecheap_client_ip']) OR kind LIKE 'apikey:%' OR kind LIKE 'custom:%');

-- Regression tests evaluate the installed database rule without storing credentials.
DO $$
DECLARE
  rule text;
  test_kind text;
  accepted boolean;
BEGIN
  SELECT pg_get_expr(conbin, conrelid) INTO STRICT rule
  FROM pg_constraint
  WHERE conrelid = 'public.provider_credentials'::regclass
    AND conname = 'provider_credentials_kind_check';
  FOREACH test_kind IN ARRAY ARRAY['namecheap_api_user','namecheap_api_key','namecheap_client_ip'] LOOP
    EXECUTE format('SELECT %s FROM (SELECT $1::text AS kind) AS candidate', rule)
      INTO accepted USING test_kind;
    IF accepted IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Namecheap credential kind regression: %', test_kind;
    END IF;
  END LOOP;
  EXECUTE format('SELECT %s FROM (SELECT $1::text AS kind) AS candidate', rule)
    INTO accepted USING 'unsupported_regression_test_kind';
  IF accepted IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Unknown credential kinds must remain rejected';
  END IF;
END $$;