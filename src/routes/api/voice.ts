import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { authenticateRequest } from "@/lib/auth.server";
import { isSuspended, SUSPENDED_MESSAGE } from "@/lib/active-user.server";
import { enforceRateLimit, jsonError } from "@/lib/api-guard.server";
import { VOICES } from "@/lib/voices";

const Body = z.object({
  text: z.string().trim().min(1).max(2500),
  voiceId: z.string().refine((v) => VOICES.some((x) => x.id === v), "Unknown voice"),
});

export const Route = createFileRoute("/api/voice")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const auth = await authenticateRequest(request).catch(() => null);
        if (!auth) return jsonError("You need to sign in to continue.", 401);
        if (await isSuspended(auth.supabase, auth.userId)) return jsonError(SUSPENDED_MESSAGE, 403);
        try {
          enforceRateLimit("image", auth.userId);
        } catch (e) {
          return jsonError(e instanceof Error ? e.message : "Rate limit reached.", 429);
        }
        const parsed = Body.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return jsonError("Enter some text (up to 2,500 characters) and pick a voice.", 400);

        const { resolveStoredKey } = await import("@/lib/ai/providers.server");
        const key = await resolveStoredKey("elevenlabs").catch(() => null);
        if (!key) return jsonError("Voice Studio isn't set up yet. Add the ElevenLabs key in Admin.", 503);

        const { spendCredits, refundCredits, InsufficientCreditsError } = await import("@/lib/credits.server");
        try {
          await spendCredits(auth.userId, "image");
        } catch (e) {
          if (e instanceof InsufficientCreditsError) return jsonError(e.message, 402);
          throw e;
        }
        const res = await fetch(
          `https://api.elevenlabs.io/v1/text-to-speech/${parsed.data.voiceId}?output_format=mp3_44100_128`,
          {
            method: "POST",
            headers: { "xi-api-key": key, "content-type": "application/json" },
            body: JSON.stringify({ text: parsed.data.text, model_id: "eleven_multilingual_v2" }),
          },
        ).catch(() => null);
        if (!res || !res.ok) {
          await refundCredits(auth.userId, "image");
          const status = res?.status ?? 0;
          console.error("voice provider failed", status);
          return jsonError(
            status === 401 ? "The ElevenLabs key was refused. Check it in Admin." : "The voice service couldn't make this audio. Your credits were returned.",
            502,
          );
        }
        return new Response(res.body, { headers: { "content-type": "audio/mpeg", "cache-control": "no-store" } });
      },
    },
  },
});
