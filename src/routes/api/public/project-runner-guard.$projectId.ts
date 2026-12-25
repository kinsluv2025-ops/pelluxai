import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "authorization, content-type",
};
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: { ...CORS, "cache-control": "no-store" } });

/**
 * For apps whose page controls a bot on their own outside service: reports whether the Pellux runner is off. It changes
 * nothing; the per-minute scheduler switches a left-on runner off. The caller must be signed in to that outside service with the project owner's confirmed email.
 */
export const Route = createFileRoute("/api/public/project-runner-guard/$projectId")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      POST: async ({ request, params }) => {
        try {
          const projectId = params.projectId;
          if (!z.string().uuid().safeParse(projectId).success) return json({ error: "not_found" }, 404);
          let body: unknown = null;
          try { body = JSON.parse((await request.text()).slice(0, 5000)); } catch { /* token may come in the header */ }
          const fromBody = z.object({ token: z.string().max(4000) }).safeParse(body);
          const token = (fromBody.success ? fromBody.data.token : (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "")).trim();
          if (!token) return json({ error: "Sign in first" }, 401);

          const { enforceRateLimit } = await import("@/lib/api-guard.server");
          // Keyed on the caller's address only, so changing the token cannot dodge the limit.
          try { enforceRateLimit("chat", `runner-guard:${projectId}:${request.headers.get("cf-connecting-ip") ?? "anon"}`); } catch { return json({ error: "Too many tries. Wait a minute." }, 429); }

          const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
          const guard = await import("@/lib/bot-delegation.server");
          if (!(await guard.isDelegated(db, projectId))) return json({ error: "not_found" }, 404);
          const { data: env } = await db.from("project_files").select("content").eq("project_id", projectId).eq("path", ".env").maybeSingle();
          const backend = guard.liveBackendFromEnv(env?.content ?? "");
          if (!backend) return json({ error: "not_found" }, 404);
          const account = await guard.outsideAccount(backend, token);
          if (!account) return json({ error: "Sign in first" }, 401);
          // Being signed in to the outside service is not membership of this project: only the Pellux project owner
          // (same confirmed email) may learn anything about its bot.
          const { data: project } = await db.from("projects").select("user_id").eq("id", projectId).maybeSingle();
          const owner = project?.user_id ? (await db.auth.admin.getUserById(project.user_id)).data?.user : null;
          if (!guard.isProjectOwnerAccount(account, owner?.email_confirmed_at ? owner.email : null)) return json({ error: "Only the project owner can check the Pellux bot." }, 403);

          // Read-only even for the owner: the per-minute scheduler is what switches a runner off.
          const check = await guard.readRunnerState(db, projectId);
          // A duplicate still pointing at the original's service must not control that service's bot.
          const ownService = await guard.ownsOutsideService(db, projectId, backend);
          return json({ connected: true, ownService, stopped: check.stopped, stoppedNow: check.stoppedNow > 0, lastRun: check.lastRun });
        } catch (error) {
          console.error("[project-runner-guard]", error instanceof Error ? error.name : "error");
          return json({ error: "Could not check the Pellux bot right now." }, 502);
        }
      },
    },
  },
});
