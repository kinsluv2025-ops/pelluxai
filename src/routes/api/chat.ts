import { createFileRoute } from "@tanstack/react-router";

import { authenticateRequest } from "@/lib/auth.server";
import { chatRequestSchema } from "@/lib/validation";
import { checkRateLimit } from "@/lib/rate-limit.server";

const MAX_BODY_BYTES = 200_000;

function jsonError(message: string, status: number) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // SECURITY: identity comes from the verified session token only.
        const auth = await authenticateRequest(request).catch(() => null);
        if (!auth) return jsonError("You need to sign in to use chat.", 401);

        const raw = await request.text();
        if (raw.length > MAX_BODY_BYTES) return jsonError("Request is too large.", 413);

        let body: unknown;
        try {
          body = JSON.parse(raw);
        } catch {
          return jsonError("Invalid request.", 400);
        }

        const parsed = chatRequestSchema.safeParse(body);
        if (!parsed.success) return jsonError("Invalid request.", 400);

        try {
          checkRateLimit(`chat:${auth.userId}`, 30, 60_000);
        } catch (e) {
          return jsonError(e instanceof Error ? e.message : "Rate limit reached.", 429);
        }

        const { gatewayTextProvider, ProviderError } = await import("@/lib/ai/providers.server");

        try {
          const upstream = await gatewayTextProvider.generateText({
            messages: parsed.data.messages,
            ...(parsed.data.model ? { model: parsed.data.model } : {}),
            stream: true,
          });

          // Best-effort usage accounting (never blocks the response).
          void auth.supabase.from("api_usage").insert({
            user_id: auth.userId,
            provider: gatewayTextProvider.id,
            model: parsed.data.model ?? null,
            operation: "chat",
          });

          return new Response(upstream.body, {
            status: 200,
            headers: {
              "content-type": "text/event-stream",
              "cache-control": "no-store",
              connection: "keep-alive",
            },
          });
        } catch (error) {
          const status = error instanceof ProviderError ? error.status : 502;
          const message =
            error instanceof ProviderError
              ? error.message
              : "The AI service is unavailable right now.";
          return jsonError(message, status);
        }
      },
    },
  },
});
