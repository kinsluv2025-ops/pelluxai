import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { enforceRateLimit, jsonError } from "@/lib/api-guard.server";

const schema = z.object({
  room: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  name: z.string().max(80).optional().transform((v) => v?.replace(/[^A-Za-z0-9 _.-]/g, "").slice(0, 48) || undefined),
  ttl_seconds: z.number().int().min(60).max(3600).optional(),
  // Apps proxying viewers must send publish:false so watch-only tokens cannot broadcast.
  publish: z.boolean().optional(),
  canPublish: z.boolean().optional(),
}).passthrough();

function presentedKey(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  const bearer = header.toLowerCase().startsWith("bearer ") ? header.slice(7) : "";
  return (request.headers.get("x-api-key") ?? bearer).trim();
}

/** Developer endpoint: returns a LiveKit room token for paying subscribers. */
export const Route = createFileRoute("/api/public/v1/livekit/token")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      POST: async ({ request }) => withCors(await handle(request)),
    },
  },
});

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "authorization, x-api-key, content-type",
};

function withCors(res: Response): Response {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
  return out;
}

async function handle(request: Request): Promise<Response> {
        const key = presentedKey(request);
        if (!key) return jsonError("Missing API key.", 401);
        const { userIdForApiKey } = await import("@/lib/api-keys.server");
        const userId = await userIdForApiKey(key);
        if (!userId) return jsonError("Invalid or revoked API key.", 401);

        let body: unknown;
        try {
          body = JSON.parse((await request.text()).slice(0, 4000));
        } catch {
          return jsonError("Invalid JSON body.", 400);
        }
        const parsed = schema.safeParse(body);
        if (!parsed.success) return jsonError('Send {"room":"my-room"}.', 400);

        try {
          enforceRateLimit("project", userId);
        } catch (error) {
          return jsonError(error instanceof Error ? error.message : "Rate limit reached.", 429);
        }

        const { hasActiveDevSubscription, issueRoomToken, LiveKitNotConfiguredError } = await import(
          "@/lib/livekit.server"
        );
        if (!(await hasActiveDevSubscription(userId))) {
          return jsonError("Start the free trial or an active developer plan to use live voice and video.", 402);
        }
        try {
          const result = await issueRoomToken(userId, parsed.data.room, parsed.data.name, parsed.data.ttl_seconds, (parsed.data.canPublish ?? parsed.data.publish) !== false);
          return Response.json(result, { headers: { "cache-control": "no-store" } });
        } catch (error) {
          if (error instanceof LiveKitNotConfiguredError) return jsonError(error.message, 503);
          console.error("[livekit/token] failure", error);
          return jsonError("Could not create a room token.", 502);
        }
}
