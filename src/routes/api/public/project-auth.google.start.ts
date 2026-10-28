import { createFileRoute } from "@tanstack/react-router";

// Starts Google sign-in with a project owner's own Google OAuth client.
export const Route = createFileRoute("/api/public/project-auth/google/start")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const project = url.searchParams.get("project") ?? "";
        const nonce = url.searchParams.get("nonce") ?? "";
        if (!/^[0-9a-f-]{36}$/i.test(project) || !/^[a-f0-9]{32,64}$/.test(nonce)) {
          return new Response("Invalid sign-in link.", { status: 400 });
        }
        const auth = await import("@/lib/project-auth.server");
        const row = await auth.getAuthSettingsRow(project);
        if (!row?.google_client_id || !row?.google_client_secret || row.google_enabled === false) {
          return new Response("Google sign-in isn't set up for this app.", { status: 400 });
        }
        const state = await auth.createOAuthState(project, nonce);
        const params = new URLSearchParams({
          client_id: row.google_client_id,
          redirect_uri: `${url.origin}/api/public/project-auth/google/callback`,
          response_type: "code",
          scope: "openid email profile",
          state,
          prompt: "select_account",
        });
        return Response.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`, 302);
      },
    },
  },
});
