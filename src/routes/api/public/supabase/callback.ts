import { createFileRoute } from "@tanstack/react-router";

import { SUPABASE_CALLBACK_PATH } from "@/lib/supabase-oauth";

function page(ok: boolean, message: string) {
  const safe = message.replace(/[<>&"]/g, "");
  const payload = JSON.stringify({ type: ok ? "pellux-supabase-connected" : "pellux-supabase-failed", message: safe });
  return new Response(
    `<!DOCTYPE html><html><head><title>Supabase</title></head><body style="font-family:sans-serif;padding:24px">
<p>${safe}</p><script>
if (window.opener) { window.opener.postMessage(${payload.replace(/<\//g, "<\\/")}, window.location.origin); window.close(); }
else { setTimeout(function(){ window.location.href = "/build"; }, 1200); }
</script></body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } },
  );
}

export const Route = createFileRoute("/api/public/supabase/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const { githubCallbackOrigin } = await import("@/lib/github-origin");
        let origin: string;
        try { origin = githubCallbackOrigin(url.origin, process.env["NODE_ENV"] === "development"); }
        catch { return page(false, "Supabase sign-in must return to an approved Pellux AI address."); }
        const code = url.searchParams.get("code");
        const state = url.searchParams.get("state");
        if (!code || code.length > 2000 || !state || state.length > 100) return page(false, "Supabase connection was cancelled.");

        // The state row is the caller check: it was created for a signed-in account and works once.
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: rows } = await supabaseAdmin
          .from("supabase_oauth_states")
          .delete()
          .eq("state", state)
          .select("user_id, code_verifier, created_at");
        const row = rows?.[0];
        if (!row || Date.now() - new Date(row.created_at).getTime() > 10 * 60_000) {
          return page(false, "This sign-in link expired. Please try again.");
        }

        const { supabaseOAuthConfig, supabaseTokenRequest, saveSupabaseTokens } = await import("@/lib/supabase-oauth.server");
        const { clientId, clientSecret } = await supabaseOAuthConfig();
        if (!clientId || !clientSecret) return page(false, "Supabase is not set up yet.");

        const tokens = await supabaseTokenRequest({
          grant_type: "authorization_code",
          code,
          redirect_uri: `${origin}${SUPABASE_CALLBACK_PATH}`,
          code_verifier: row.code_verifier,
        });
        if (!tokens) return page(false, "Supabase did not approve the connection. Check the Client ID, Client secret and callback address in Admin.");
        if (!(await saveSupabaseTokens(row.user_id, tokens))) return page(false, "Could not save the connection.");
        return page(true, "Supabase connected. You can close this window.");
      },
    },
  },
});
