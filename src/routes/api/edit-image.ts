import { createFileRoute } from "@tanstack/react-router";

import { authenticateRequest } from "@/lib/auth.server";
import { isSuspended, SUSPENDED_MESSAGE } from "@/lib/active-user.server";
import { enforceRateLimit, jsonError } from "@/lib/api-guard.server";
import { editUploadedMedia } from "@/lib/image-gateway.server";

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const VIDEO_TYPES = new Set(["video/mp4", "video/webm"]);
const SIZES = new Set(["1024x1024", "1536x1024", "1024x1536"]);
const QUALITIES = new Set(["low", "medium", "high", "xhigh", "max", "auto"]);

export const Route = createFileRoute("/api/edit-image")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const auth = await authenticateRequest(request).catch(() => null);
        if (!auth) return jsonError("You need to sign in to continue.", 401);
        if (await isSuspended(auth.supabase, auth.userId)) return jsonError(SUSPENDED_MESSAGE, 403);
        try {
          enforceRateLimit("image", auth.userId);
        } catch (error) {
          return jsonError(error instanceof Error ? error.message : "Rate limit reached.", 429);
        }

        let form: FormData;
        try {
          form = await request.formData();
        } catch {
          return jsonError("The uploaded file could not be read.", 400);
        }
        const allMedia = form.getAll("media");
        const media = allMedia[0];
        const extras = allMedia.slice(1);
        if (allMedia.length > 16) return jsonError("Upload up to 16 pictures at a time.", 400);
        if (extras.some((f) => !(f instanceof File) || !IMAGE_TYPES.has(f.type) || f.size === 0 || f.size > MAX_UPLOAD_BYTES)) {
          return jsonError("Extra files must be JPG, PNG, WebP, or GIF pictures under 20 MB.", 400);
        }
        const prompt = form.get("prompt");
        const size = form.get("size");
        const quality = form.get("quality");
        const stream = form.get("stream") !== "false";
        if (!(media instanceof File) || typeof prompt !== "string" || !prompt.trim()) {
          return jsonError("Choose an image or video and describe the edit.", 400);
        }
        if (media.size === 0 || media.size > MAX_UPLOAD_BYTES) {
          return jsonError("Choose a file smaller than 20 MB.", 413);
        }
        const kind: "image" | "video" | null = IMAGE_TYPES.has(media.type)
          ? "image"
          : VIDEO_TYPES.has(media.type)
            ? "video"
            : null;
        if (kind === "video" && extras.length) return jsonError("Videos can only be edited one at a time.", 400);
        if (!kind) return jsonError("Use a JPG, PNG, WebP, GIF, MP4, or WebM file.", 400);
        if (typeof size === "string" && size && !SIZES.has(size)) return jsonError("Invalid image size.", 400);
        if (typeof quality === "string" && quality && !QUALITIES.has(quality)) return jsonError("Invalid quality.", 400);

        const { spendCredits, refundCredits, InsufficientCreditsError } = await import(
          "@/lib/credits.server"
        );
        try {
          await spendCredits(auth.userId, "image");
        } catch (error) {
          if (error instanceof InsufficientCreditsError) return jsonError(error.message, 402);
          return jsonError("Could not check your credits. Please try again.", 502);
        }
        // One charge, at most one refund: several failure paths below can be reached for the same edit.
        const { refundOnce } = await import("@/lib/refund-once");
        const refund = refundOnce(() => refundCredits(auth.userId, "image"));

        try {
          const editInput = {
            file: media,
            extraFiles: extras as File[],
            kind,
            prompt: prompt.trim().slice(0, 4_000),
            stream,
            ...(kind === "image" && typeof size === "string" && size ? { size } : {}),
            ...(kind === "image" && typeof quality === "string" && quality ? { quality } : {}),
          };
          if (stream) {
            // Open the stream right away and send keep-alive pings, so slow edits
            // (several providers tried in turn) don't get cut off as "Failed to fetch".
            const enc = new TextEncoder();
            const body = new ReadableStream<Uint8Array>({
              async start(controller) {
                controller.enqueue(enc.encode(": open\n\n"));
                const ping = setInterval(() => {
                  try {
                    controller.enqueue(enc.encode(": ping\n\n"));
                  } catch {
                    clearInterval(ping);
                  }
                }, 5_000);
                const fail = (message: string) =>
                  controller.enqueue(
                    enc.encode(`event: error\ndata: ${JSON.stringify({ type: "error", error: { message } })}\n\n`),
                  );
                try {
                  const upstream = await editUploadedMedia(editInput);
                  // Heartbeats are safe while waiting, but must never be inserted
                  // between chunks of a provider's SSE event (large image frames
                  // commonly span chunks). That corrupts the JSON image payload.
                  clearInterval(ping);
                  if (!upstream.ok) {
                    await refund();
                    const raw = await upstream.text();
                    let message = "Image editing failed.";
                    try {
                      const p = JSON.parse(raw) as { error?: string | { message?: string } };
                      message = (typeof p.error === "string" ? p.error : p.error?.message) ?? message;
                    } catch {
                      if (raw) message = raw.slice(0, 300);
                    }
                    fail(message);
                  } else if (upstream.body) {
                    const reader = upstream.body.getReader();
                    try {
                      while (true) {
                        const { done, value } = await reader.read();
                        if (done) break;
                        controller.enqueue(value);
                      }
                    } finally {
                      await reader.cancel().catch(() => undefined);
                      reader.releaseLock();
                    }
                  }
                } catch (error) {
                  clearInterval(ping);
                  await refund().catch((refundError) => console.error("[image] refund failed", refundError));
                  try {
                    // Separate an interrupted upstream frame from this error.
                    controller.enqueue(enc.encode("\n\n"));
                    fail(error instanceof Error ? error.message : "Image editing failed.");
                  } catch {
                    // The browser has disconnected; there is no stream to write.
                  }
                } finally {
                  clearInterval(ping);
                  try { controller.close(); } catch { /* Already disconnected. */ }
                }
              },
            });
            return new Response(body, {
              headers: { "content-type": "text/event-stream", "cache-control": "no-store" },
            });
          }
          const upstream = await editUploadedMedia(editInput);
          if (!upstream.ok) await refund();
          return new Response(upstream.body, {
            status: upstream.status,
            headers: {
              "content-type": upstream.headers.get("content-type") ?? "application/json",
              "cache-control": "no-store",
            },
          });
        } catch (error) {
          await refund();
          const status = typeof error === "object" && error && "status" in error ? Number(error.status) : 502;
          const message = error instanceof Error ? error.message : "Image editing failed.";
          return jsonError(message, status);
        }
      },
    },
  },
});