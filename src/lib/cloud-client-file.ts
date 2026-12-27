/** The app-side connection file. Holds the address and publishable key only. */
export const clientFile = (url: string, key: string) => `import { createClient } from "@supabase/supabase-js";

// Connected automatically by Pellux Cloud. The publishable key is safe in browser code.
export const SUPABASE_URL = ${JSON.stringify(url)};
export const SUPABASE_ANON_KEY = ${JSON.stringify(key)};
export const isBackendConfigured = true;
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
`;
