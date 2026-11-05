import { createFileRoute } from "@tanstack/react-router";

import { authenticateRequest } from "@/lib/auth.server";
import { isSuspended, SUSPENDED_MESSAGE } from "@/lib/active-user.server";
import { enforceRateLimit, jsonError } from "@/lib/api-guard.server";

const MAX_AUDIO_BYTES = 20 * 1024 * 1024;

/** Turns a short voice recording from the chat mic into text. */
export const Route = createFileRoute("/api/transcribe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const auth = await authenticateRequest(request).catch(() => null);
        if (!auth) return jsonError("You need to sign in to continue.", 401);
        if (await isSuspended(auth.supabase, auth.userId)) return jsonError(SUSPENDED_MESSAGE, 403);
        try {
          enforceRateLimit("ocr", auth.userId);
        } catch (error) {
          return jsonError(error instanceof Error ? error.message : "Rate limit reached.", 429);
        }
        const declared = Number(request.headers.get("content-length") || 0);
        if (declared > MAX_AUDIO_BYTES + 100_000) return jsonError("Recording is too long.", 413);

        let form: FormData;
        try {
          form = await request.formData();
        } catch {
          return jsonError("The recording could not be read.", 400);
        }
        const file = form.get("file");
        if (!(file instanceof File) || !file.size) return jsonError("No audio was recorded.", 400);
        if (file.size > MAX_AUDIO_BYTES) return jsonError("Recording is too long.", 413);
        if (!file.type.startsWith("audio/") && !file.type.startsWith("video/")) {
          return jsonError("Unsupported audio format.", 400);
        }

        const apiKey = process.env["LOVABLE_API_KEY"];
        if (!apiKey) return jsonError("Voice input is not configured.", 500);

        const upstream = new FormData();
        upstream.append("model", "openai/gpt-transcribe");
        upstream.append("file", file, file.name || "speech.webm");
        upstream.append("response_format", "json");
        const res = await fetch("https://ai.gateway.lovable.dev/v1/audio/transcriptions", {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}` },
          body: upstream,
          signal: request.signal,
        });
        if (!res.ok) {
          const msg =
            res.status === 429
              ? "Voice input is busy. Try again in a moment."
              : res.status === 402
                ? "Voice input is paused: AI credits ran out."
                : "Could not understand the recording.";
          return jsonError(msg, res.status === 429 || res.status === 402 ? res.status : 502);
        }
        const data = (await res.json().catch(() => ({}))) as { text?: string };
        return new Response(JSON.stringify({ text: (data.text ?? "").trim() }), {
          headers: { "content-type": "application/json", "cache-control": "no-store" },
        });
      },
    },
  },
});
