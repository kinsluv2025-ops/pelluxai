ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS marketplace_price_cents integer,
  ADD COLUMN IF NOT EXISTS marketplace_currency text NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS marketplace_contact text;