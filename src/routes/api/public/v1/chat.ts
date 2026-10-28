import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { enforceRateLimit, jsonError, MAX_BODY_BYTES } from "@/lib/api-guard.server";

const publicChatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"], { message: "Only user and assistant messages are allowed." }),
        content: z.string().min(1).max(16_000),
      }),
    )
    .min(1)
    .max(60),
});

function presentedKey(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  const bearer = header.toLowerCase().startsWith("bearer ") ? header.slice(7) : "";
  return (request.headers.get("x-api-key") ?? bearer).trim();
}

/**
 * Public developer endpoint. Authenticated by a personal API key created in
 * Settings → Developer API keys, never by a browser session.
 */
export const Route = createFileRoute("/api/public/v1/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const key = presentedKey(request);
        if (!key) return jsonError("Missing API key.", 401);

        const { userIdForApiKey } = await import("@/lib/api-keys.server");
        const userId = await userIdForApiKey(key);
        if (!userId) return jsonError("Invalid or revoked API key.", 401);

        const raw = await request.text();
        if (raw.length > MAX_BODY_BYTES) return jsonError("Request is too large.", 413);

        let body: unknown;
        try {
          body = JSON.parse(raw);
        } catch {
          return jsonError("Invalid JSON body.", 400);
        }
        const parsed = publicChatSchema.safeParse(body);
        if (!parsed.success) {
          return jsonError('Send {"messages":[{"role":"user","content":"..."}]}.', 400);
        }

        try {
          enforceRateLimit("chat", userId);
        } catch (error) {
          return jsonError(error instanceof Error ? error.message : "Rate limit reached.", 429);
        }

        const { spendCredits, InsufficientCreditsError } = await import("@/lib/credits.server");
        try {
          await spendCredits(userId, "chat");
        } catch (error) {
          if (error instanceof InsufficientCreditsError) return jsonError(error.message, 402);
          return jsonError("Could not check your credits. Please try again.", 502);
        }

        const { geminiChat, GeminiError } = await import("@/lib/ai/gemini.server");
        try {
          const { reply, model } = await geminiChat(
            parsed.data.messages,
            "You are Pellux AI, a helpful workspace assistant.",
          );

          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          void supabaseAdmin
            .from("api_usage")
            .insert({ user_id: userId, provider: "gemini", model, operation: "api-chat" });

          return new Response(JSON.stringify({ reply, model }), {
            status: 200,
            headers: { "content-type": "application/json", "cache-control": "no-store" },
          });
        } catch (error) {
          if (error instanceof GeminiError) return jsonError(error.message, error.status);
          if (request.signal.aborted) return new Response(null, { status: 499 });
          console.error("[api/public/v1/chat] failure", error);
          return jsonError("The AI service is unavailable right now.", 502);
        }
      },
    },
  },
});
