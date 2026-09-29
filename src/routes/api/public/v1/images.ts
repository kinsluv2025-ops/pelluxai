import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { enforceRateLimit, jsonError, MAX_BODY_BYTES } from "@/lib/api-guard.server";

const publicImageSchema = z.object({
  prompt: z.string().trim().min(1).max(4000),
  size: z.enum(["1024x1024", "1536x1024", "1024x1536"]).optional(),
  negativePrompt: z.string().max(1000).optional(),
});

function presentedKey(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  const bearer = header.toLowerCase().startsWith("bearer ") ? header.slice(7) : "";
  return (request.headers.get("x-api-key") ?? bearer).trim();
}

/** Public developer image endpoint, authenticated by a personal API key. */
export const Route = createFileRoute("/api/public/v1/images")({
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
        const parsed = publicImageSchema.safeParse(body);
        if (!parsed.success) return jsonError('Send {"prompt":"..."}.', 400);

        try {
          enforceRateLimit("image", userId);
        } catch (error) {
          return jsonError(error instanceof Error ? error.message : "Rate limit reached.", 429);
        }

        const { spendCredits, refundCredits, InsufficientCreditsError } = await import(
          "@/lib/credits.server"
        );
        try {
          await spendCredits(userId, "image");
        } catch (error) {
          if (error instanceof InsufficientCreditsError) return jsonError(error.message, 402);
          return jsonError("Could not check your credits. Please try again.", 502);
        }

        const { gatewayImageProvider, resolveProvider } = await import("@/lib/ai/providers.server");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        try {
          const resolved = await resolveProvider("image");
          const { url } = await gatewayImageProvider.generateImage({
            prompt: parsed.data.prompt,
            model: resolved.model,
            size: parsed.data.size,
            negativePrompt: parsed.data.negativePrompt,
          });

          // Large base64 results aren't stored; https URLs are saved to the gallery.
          const storedUrl = url.startsWith("data:") && url.length > 2_000_000 ? null : url;
          const { data: row } = await supabaseAdmin
            .from("generations")
            .insert({
              user_id: userId,
              type: "image",
              provider: gatewayImageProvider.id,
              model: resolved.model ?? null,
              prompt: parsed.data.prompt,
              status: "completed",
              output_url: storedUrl,
              metadata: { size: parsed.data.size ?? null, source: "api" },
            })
            .select("id")
            .single();
          void supabaseAdmin.from("api_usage").insert({
            user_id: userId,
            provider: gatewayImageProvider.id,
            model: resolved.model ?? null,
            operation: "api-image",
          });

          return new Response(
            JSON.stringify({ id: row?.id ?? null, url, model: resolved.model ?? null }),
            { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store" } },
          );
        } catch (error) {
          await refundCredits(userId, "image");
          if (request.signal.aborted) return new Response(null, { status: 499 });
          console.error("[api/public/v1/images] failure", error);
          const status = (error as { status?: number })?.status;
          if (status === 402) return jsonError("AI credits are used up. Top up to continue.", 402);
          if (status === 429) return jsonError("Too many requests. Try again shortly.", 429);
          return jsonError("Image generation failed. Try again.", 502);
        }
      },
    },
  },
});
