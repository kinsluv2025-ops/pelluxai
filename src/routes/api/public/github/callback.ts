import { createFileRoute } from "@tanstack/react-router";

function page(ok: boolean, message: string) {
  const safe = message.replace(/[<>&"]/g, "");
  const payload = JSON.stringify({ type: ok ? "pellux-github-connected" : "pellux-github-failed", message: safe });
  return new Response(
    `<!DOCTYPE html><html><head><title>GitHub</title></head><body style="font-family:sans-serif;padding:24px">
<p>${safe}</p><script>
if (window.opener) { window.opener.postMessage(${payload.replace(/<\//g, "<\\/")}, window.location.origin); window.close(); }
else { setTimeout(function(){ window.location.href = "/build"; }, 1200); }
</script></body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );
}

export const Route = createFileRoute("/api/public/github/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const { githubCallbackOrigin } = await import("@/lib/github-origin");
        let origin: string;
        try { origin = githubCallbackOrigin(url.origin, process.env['NODE_ENV'] === 'development'); }
        catch { return page(false, "GitHub sign-in must return to an approved Pellux AI address."); }
        const code = url.searchParams.get("code");
        const state = url.searchParams.get("state");
        if (!code || !state || state.length > 100) return page(false, "GitHub connection was cancelled.");

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: row } = await supabaseAdmin
          .from("github_oauth_states")
          .select("user_id, created_at")
          .eq("state", state)
          .maybeSingle();
        await supabaseAdmin.from("github_oauth_states").delete().eq("state", state);
        if (!row || Date.now() - new Date(row.created_at).getTime() > 10 * 60_000) {
          return page(false, "This sign-in link expired. Please try again.");
        }

        const { githubOAuthConfig } = await import("@/lib/github.server");
        const { clientId, clientSecret } = await githubOAuthConfig();
        if (!clientId || !clientSecret) return page(false, "GitHub is not set up yet.");

        const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
          method: "POST",
          headers: { Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify({
            client_id: clientId,
            client_secret: clientSecret,
            code,
            redirect_uri: `${origin}/api/public/github/callback`,
          }),
        });
        const tok = (await tokenRes.json().catch(() => ({}))) as { access_token?: string; error_description?: string };
        if (!tok.access_token) return page(false, tok.error_description ?? "GitHub did not approve the connection.");

        const me = await fetch("https://api.github.com/user", {
          headers: { Authorization: `Bearer ${tok.access_token}`, Accept: "application/vnd.github+json", "User-Agent": "Pellux-AI" },
        });
        const user = (await me.json().catch(() => ({}))) as { login?: string; avatar_url?: string };
        if (!me.ok || !user.login) return page(false, "Could not read your GitHub account.");

        const { error } = await supabaseAdmin.from("github_connections").upsert({
          user_id: row.user_id,
          login: user.login,
          avatar_url: user.avatar_url ?? null,
          access_token: tok.access_token,
          updated_at: new Date().toISOString(),
        });
        if (error) return page(false, "Could not save the connection.");
        return page(true, `Connected to GitHub as ${user.login}. You can close this window.`);
      },
    },
  },
});
