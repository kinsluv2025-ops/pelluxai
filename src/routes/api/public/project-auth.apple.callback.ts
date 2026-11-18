import { createFileRoute } from "@tanstack/react-router";

const page = (msg: string, ok: boolean) =>
  new Response(
    `<!doctype html><meta name="viewport" content="width=device-width"><title>Sign in</title><body style="font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0;background:#0b0b10;color:#eee"><p>${msg}</p>${ok ? "<script>setTimeout(function(){window.close()},700)</script>" : ""}</body>`,
    { status: ok ? 200 : 400, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );

function decodePayload(jwt: string) {
  const part = jwt.split(".")[1] ?? "";
  const b = part.replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(atob(b + "=".repeat((4 - (b.length % 4)) % 4))) as { aud?: unknown; iss?: unknown; email?: unknown; email_verified?: unknown };
}

// Finishes Apple sign-in (Apple posts the form back here); the app picks up the login by polling.
export const Route = createFileRoute("/api/public/project-auth/apple/callback")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const url = new URL(request.url);
        const form = await request.formData().catch(() => null);
        const code = form?.get("code");
        const state = form?.get("state");
        if (typeof code !== "string" || typeof state !== "string") return page("Sign-in was cancelled.", false);
        const auth = await import("@/lib/project-auth.server");
        const st = await auth.consumeOAuthState(state);
        if (!st) return page("This sign-in link expired. Please try again.", false);
        const row = await auth.getAuthSettingsRow(st.projectId);
        if (!auth.appleReady(row)) return page("Apple sign-in isn't set up for this app.", false);
        try {
          const tok = await fetch("https://appleid.apple.com/auth/token", {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              code,
              client_id: row.apple_services_id,
              client_secret: await auth.appleClientSecret(row),
              redirect_uri: `${url.origin}/api/public/project-auth/apple/callback`,
              grant_type: "authorization_code",
            }),
          });
          const t = (await tok.json()) as { id_token?: string };
          if (!tok.ok || !t.id_token) return page("Apple didn't accept these app keys. Check the Services ID, Team ID, Key ID and key.", false);
          // Token came straight from Apple over TLS in exchange for our signed secret.
          const p = decodePayload(t.id_token);
          if (p.aud !== row.apple_services_id || p.iss !== "https://appleid.apple.com") return page("Could not verify Apple sign-in.", false);
          const email = typeof p.email === "string" ? p.email.toLowerCase() : "";
          if (!email || (p.email_verified !== true && p.email_verified !== "true")) return page("Your Apple ID has no verified email.", false);
          let name: string | null = null;
          try {
            const u = JSON.parse(String(form?.get("user") ?? "")) as { name?: { firstName?: string; lastName?: string } };
            name = [u.name?.firstName, u.name?.lastName].filter(Boolean).join(" ") || null;
          } catch {}
          await auth.linkSocial(st.projectId, email, "apple", name, st.nonce);
          return page("Signed in. You can close this window.", true);
        } catch {
          return page("Could not finish sign-in. Please try again.", false);
        }
      },
    },
  },
});
