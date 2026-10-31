ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS icon_url text,
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS banner_url text,
  ADD COLUMN IF NOT EXISTS in_marketplace boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS marketplace_category text,
  ADD COLUMN IF NOT EXISTS marketplace_tags text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS marketplace_content text,
  ADD COLUMN IF NOT EXISTS marketplace_listed_at timestamptz;
CREATE INDEX IF NOT EXISTS projects_marketplace_idx ON public.projects (marketplace_listed_at DESC) WHERE in_marketplace;