import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "authorization, content-type",
};
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: { ...CORS, "cache-control": "no-store" } });

/** Live video passes for a hosted app's own signed-in members; the app's backend confirms who they are and what they may join. */
export const Route = createFileRoute("/api/public/project-live/$projectId")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      POST: async ({ request, params }) => {
        try {
          const projectId = params.projectId;
          if (!z.string().uuid().safeParse(projectId).success) return json({ error: "not_found" }, 404);
          const { liveBody, liveBackendFromEnv, resolveLivePass } = await import("@/lib/project-live.server");
          let raw: unknown;
          try { raw = JSON.parse((await request.text()).slice(0, 2000)); } catch { return json({ error: "invalid_body" }, 400); }
          const parsed = liveBody.safeParse(raw);
          if (!parsed.success) return json({ error: "invalid_body" }, 400);
          const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
          if (!token) return json({ error: "Sign in first" }, 401);

          // Limit before any lookup, so repeated tries cannot be used to hammer the app's accounts service.
          const { enforceRateLimit } = await import("@/lib/api-guard.server");
          const caller = `${request.headers.get("cf-connecting-ip") ?? "anon"}:${token.slice(-16)}`;
          try { enforceRateLimit("chat", `live:${projectId}:${caller}`); } catch { return json({ error: "Too many tries. Wait a minute." }, 429); }

          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: project } = await supabaseAdmin.from("projects").select("id, user_id, is_published").eq("id", projectId).maybeSingle();
          if (!project?.is_published) return json({ error: "not_found" }, 404);
          const { data: env } = await supabaseAdmin.from("project_files").select("content").eq("project_id", projectId).eq("path", ".env").maybeSingle();
          const backend = liveBackendFromEnv(env?.content ?? "");
          if (!backend) return json({ error: "This app has no accounts service connected." }, 503);

          const pass = await resolveLivePass(backend, token, parsed.data, { country: request.headers.get("cf-ipcountry") ?? "" });
          if ("error" in pass) return json({ error: pass.error }, pass.status);

          const live = await import("@/lib/livekit.server");
          if (!(await live.hasActiveDevSubscription(project.user_id))) return json({ error: "Live video is not active for this app." }, 402);
          let cfg: Awaited<ReturnType<typeof live.liveKitConfig>>;
          try { cfg = await live.liveKitConfig(); } catch { return json({ error: "Live video is not set up yet." }, 503); }
          // Rooms stay inside the app owner's own space, so closing the owner's rooms also closes these.
          const room = `u${project.user_id.slice(0, 8)}-${pass.room}`;
          const signed = await live.signLiveKitToken({ apiKey: cfg.key, apiSecret: cfg.secret, identity: pass.identity, room, ttlSeconds: live.MAX_ROOM_TTL, canPublish: pass.canPublish });
          return json({ token: signed, url: cfg.url, identity: pass.identity, publish: pass.canPublish, ...(pass.guestIdentity ? { guestIdentity: pass.guestIdentity } : {}) });
        } catch (error) {
          console.error("[project-live]", error instanceof Error ? error.name : "error");
          return json({ error: "Live video is unavailable right now." }, 502);
        }
      },
    },
  },
});
