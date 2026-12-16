import { createFileRoute } from "@tanstack/react-router";
import { projectGoogleOrigin } from "@/lib/project-google-origin";

// Starts Apple sign-in with a project owner's own Apple Developer keys.
export const Route = createFileRoute("/api/public/project-auth/apple/start")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        // Apple may only return to an approved Pellux AI address, never to whatever host the request named.
        let origin: string;
        try { origin = projectGoogleOrigin(url.origin, import.meta.env.DEV); }
        catch { return new Response("Invalid sign-in address.", { status: 400 }); }
        const project = url.searchParams.get("project") ?? "";
        const nonce = url.searchParams.get("nonce") ?? "";
        if (!/^[0-9a-f-]{36}$/i.test(project) || !/^[a-f0-9]{32,64}$/.test(nonce)) {
          return new Response("Invalid sign-in link.", { status: 400 });
        }
        const auth = await import("@/lib/project-auth.server");
        const row = await auth.getAuthSettingsRow(project);
        if (!auth.appleReady(row) || !row?.apple_enabled) {
          return new Response("Apple sign-in isn't set up for this app.", { status: 400 });
        }
        const state = await auth.createOAuthState(project, nonce);
        const params = new URLSearchParams({
          client_id: row.apple_services_id,
          redirect_uri: `${origin}/api/public/project-auth/apple/callback`,
          response_type: "code",
          response_mode: "form_post",
          scope: "name email",
          state,
        });
        return Response.redirect(`https://appleid.apple.com/auth/authorize?${params}`, 302);
      },
    },
  },
});
