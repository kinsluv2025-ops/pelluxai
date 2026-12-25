-- Read-only regression checks for the actual Duplicate transformation.
WITH cases(name, actual, expected) AS (VALUES
  ('environment disconnection failed', public.disconnect_duplicate_file('.env.production', E'VITE_SUPABASE_URL="https://sample.supabase.co"\nVITE_SUPABASE_ANON_KEY=sample-public-key\nAPP_TITLE=My app\nexport API_URL=https://api.example.test', '[]'), E'VITE_SUPABASE_URL=https://not-connected.invalid\nVITE_SUPABASE_ANON_KEY=not-connected\nAPP_TITLE=My app\nexport API_URL=https://not-connected.invalid'),
  ('positional database disconnection failed', public.disconnect_duplicate_file('src/client.ts', $$const client = createClient("https://sample.supabase.co", "sb_publishable_sample");$$, '[]'), $$const client = createClient("https://not-connected.invalid", "not-connected");$$),
  ('literal configuration disconnection failed', public.disconnect_duplicate_file('src/config.ts', $$const apiKey = "abc"; const serviceUrl = "https://api.example.test"; const title = "My app";$$, '[]'), $$const apiKey = "not-connected"; const serviceUrl = "https://not-connected.invalid"; const title = "My app";$$),
  ('cross-file disconnection failed', public.disconnect_duplicate_file('src/api.ts', $$fetch("https://api.example.test/v1", { headers: { authorization: "sample-private-token" } });$$, '["https://api.example.test", "sample-private-token"]'), $$fetch("https://not-connected.invalid/v1", { headers: { authorization: "not-connected" } });$$),
  ('unrelated content was modified', public.disconnect_duplicate_file('src/App.tsx', $$const image = "https://images.example.test/photo.png"; const title = "My app";$$, '[]'), $$const image = "https://images.example.test/photo.png"; const title = "My app";$$),
  ('legacy public key disconnection failed', public.disconnect_duplicate_file('src/client.ts', $$const client = createClient("https://sample.supabase.co", "eyJsample.payload.signature");$$, '[]'), $$const client = createClient("https://not-connected.invalid", "not-connected");$$)
,
  ('preserve package.json', public.disconnect_duplicate_file('package.json', $$"@supabase/supabase-js": "^2.45.4"$$, '["^2.45.4"]'), $$"@supabase/supabase-js": "^2.45.4"$$),
  ('preserve nested/package.json', public.disconnect_duplicate_file('nested/package.json', $$"@supabase/supabase-js": "^2.45.4"$$, '["^2.45.4"]'), $$"@supabase/supabase-js": "^2.45.4"$$),
  ('preserve package-lock.json', public.disconnect_duplicate_file('package-lock.json', $$"@supabase/supabase-js": "^2.45.4"$$, '["^2.45.4"]'), $$"@supabase/supabase-js": "^2.45.4"$$),
  ('preserve bun.lock', public.disconnect_duplicate_file('bun.lock', $$"@supabase/supabase-js": "^2.45.4"$$, '["^2.45.4"]'), $$"@supabase/supabase-js": "^2.45.4"$$),
  ('preserve yarn.lock', public.disconnect_duplicate_file('yarn.lock', $$"@supabase/supabase-js": "^2.45.4"$$, '["^2.45.4"]'), $$"@supabase/supabase-js": "^2.45.4"$$),
  ('preserve pnpm-lock.yaml', public.disconnect_duplicate_file('pnpm-lock.yaml', $$"@supabase/supabase-js": "^2.45.4"$$, '["^2.45.4"]'), $$"@supabase/supabase-js": "^2.45.4"$$)
)
SELECT name, actual = expected AS passed FROM cases;
