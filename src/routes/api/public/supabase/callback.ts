import { createFileRoute } from "@tanstack/react-router";

const HEADERS = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
const js = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, "");

/**
 * Hands the one-time code back to the Pellux page that started the sign-in. Nothing is exchanged or saved here:
 * the signed-in page finishes the connection, so a link opened by someone else can't attach their Supabase
 * account to the account that made the link.
 */
function page(message: string, result: { code: string; state: string } | null) {
  const safe = message.replace(/[<>&"]/g, "");
  return new Response(
    `<!DOCTYPE html><html><head><title>Supabase</title></head><body style="font-family:sans-serif;padding:24px">
<p>${safe}</p><script>
(function(){
  var result = ${js(result)}, message = ${js(safe)}, back = "/build";
  try {
    if (result) localStorage.setItem("pellux-supabase-code", JSON.stringify({ code: result.code, state: result.state, at: Date.now() }));
    var saved = sessionStorage.getItem("pellux-supabase-return");
    sessionStorage.removeItem("pellux-supabase-return");
    if (saved && saved.charAt(0) === "/" && saved.charAt(1) !== "/" && saved.charAt(1) !== "\\\\") back = saved;
  } catch (e) {}
  if (window.opener) {
    try { window.opener.postMessage({ type: result ? "pellux-supabase-code" : "pellux-supabase-failed", message: message }, window.location.origin); } catch (e) {}
    window.close();
    return;
  }
  window.close();
  setTimeout(function(){ window.location.href = back; }, 1200);
})();
</script></body></html>`,
    { headers: HEADERS },
  );
}

export const Route = createFileRoute("/api/public/supabase/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const { githubCallbackOrigin } = await import("@/lib/github-origin");
        try { githubCallbackOrigin(url.origin, process.env["NODE_ENV"] === "development"); }
        catch { return page("Supabase sign-in must return to an approved Pellux AI address.", null); }
        const code = url.searchParams.get("code");
        const state = url.searchParams.get("state");
        if (!code || code.length > 2000 || !state || state.length > 100) return page("Supabase connection was cancelled.", null);
        return page("Finishing your Supabase connection… You can close this window.", { code, state });
      },
    },
  },
});
