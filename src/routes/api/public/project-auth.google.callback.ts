import { createFileRoute } from "@tanstack/react-router";
import { projectGoogleOrigin } from '@/lib/project-google-origin';

const page = (msg: string, ok: boolean) =>
  new Response(
    `<!doctype html><meta name="viewport" content="width=device-width"><title>Sign in</title><body style="font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0;background:#0b0b10;color:#eee"><p>${msg}</p>${ok ? "<script>setTimeout(function(){window.close()},700)</script>" : ""}</body>`,
    { status: ok ? 200 : 400, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );

// Finishes Google sign-in for a project's own Google OAuth client; the app picks up the login by polling.
export const Route = createFileRoute("/api/public/project-auth/google/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        let origin: string;
        try { origin = projectGoogleOrigin(url.origin, import.meta.env.DEV); }
        catch { return page('Invalid sign-in address.', false); }
        const code = url.searchParams.get("code");
        const state = url.searchParams.get("state");
        if (!code || !state) return page("Sign-in was cancelled.", false);
        const auth = await import("@/lib/project-auth.server");
        const st = await auth.consumeOAuthState(state);
        if (!st) return page("This sign-in link expired. Please try again.", false);
        const row = await auth.getAuthSettingsRow(st.projectId);
        if (!row?.google_client_id || !row?.google_client_secret) return page("Google sign-in isn't set up for this app.", false);
        try {
          const tok = await fetch("https://oauth2.googleapis.com/token", {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              code,
              client_id: row.google_client_id,
              client_secret: row.google_client_secret,
              redirect_uri: `${origin}/api/public/project-auth/google/callback`,
              grant_type: "authorization_code",
            }),
          });
          const t = (await tok.json()) as { access_token?: string };
          if (!tok.ok || !t.access_token) return page("Google didn't accept these app keys. Check the Client ID and secret.", false);
          const ui = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
            headers: { authorization: `Bearer ${t.access_token}` },
          });
          const u = (await ui.json()) as { email?: string; email_verified?: boolean; name?: string };
          if (!u.email || u.email_verified === false) return page("Your Google account has no verified email.", false);
          await auth.linkSocial(st.projectId, u.email.toLowerCase(), "google", u.name ?? null, st.nonce);
          return page("Signed in. You can close this window.", true);
        } catch {
          return page("Could not finish sign-in. Please try again.", false);
        }
      },
    },
  },
});
