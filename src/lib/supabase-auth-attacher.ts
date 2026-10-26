import { createMiddleware } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";

/**
 * Attaches the current Supabase access token to every server-function call so
 * `requireSupabaseAuth` can derive identity server-side. Tokens close to expiry
 * are refreshed first so idle tabs don't send stale tokens.
 */
export const attachSupabaseAuth = createMiddleware({ type: "function" }).client(
  async ({ next }) => {
    if (typeof window === "undefined") return next();
    let { data } = await supabase.auth.getSession();
    let session = data.session;
    const expiresAt = session?.expires_at ? session.expires_at * 1000 : 0;
    if (session && expiresAt - Date.now() < 60_000) {
      const refreshed = await supabase.auth.refreshSession();
      session = refreshed.data.session ?? null;
    }
    const token = session?.access_token;
    if (!token) return next();
    return next({ headers: { Authorization: `Bearer ${token}` } });
  },
);
