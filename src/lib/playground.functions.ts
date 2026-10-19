import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActiveUser } from "@/lib/active-user.server";

/**
 * Public, account-free playground endpoints.
 *
 * These require a signed-in account so visitors cannot spend paid
 * provider quota anonymously. They are rate limited per visitor IP
 * and capped to short prompts so they cannot be used as a free API.
 */

const PLAYGROUND_SYSTEM =
  "You are Pellux AI, a helpful and concise assistant used in a public demo. Keep answers under 200 words.";

async function visitorKey(suffix: string) {
  const { getRequest } = await import("@tanstack/react-start/server");
  const request = getRequest();
  const ip =
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "anonymous";
  return `playground:${suffix}:${ip}`;
}

export const playgroundChat = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { prompt: string }) =>
    z.object({ prompt: z.string().trim().min(1).max(1000) }).parse(input),
  )
  .handler(async ({ data }) => {
    const { checkRateLimit } = await import("@/lib/rate-limit.server");
    try {
      // 10 demo replies per visitor per hour.
      checkRateLimit(await visitorKey("chat"), 10, 60 * 60_000);
    } catch {
      return {
        ok: false as const,
        error: "Free demo limit reached. Create a free account to keep going.",
      };
    }
    try {
      const { geminiChat } = await import("@/lib/ai/gemini.server");
      const { reply, model } = await geminiChat(
        [{ role: "user", content: data.prompt }],
        PLAYGROUND_SYSTEM,
      );
      return { ok: true as const, reply, model };
    } catch (error) {
      return {
        ok: false as const,
        error: error instanceof Error ? error.message : "The demo could not answer right now.",
      };
    }
  });

export const playgroundImage = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { prompt: string }) =>
    z.object({ prompt: z.string().trim().min(1).max(600) }).parse(input),
  )
  .handler(async ({ data }) => {
    const { checkRateLimit } = await import("@/lib/rate-limit.server");
    try {
      // 4 demo images per visitor per hour — images are the expensive call.
      checkRateLimit(await visitorKey("image"), 4, 60 * 60_000);
    } catch {
      return {
        ok: false as const,
        error: "Free image demo limit reached. Create a free account for more.",
      };
    }
    try {
      const { gatewayImageProvider, resolveProvider } = await import("@/lib/ai/providers.server");
      const resolved = await resolveProvider("image");
      const { url } = await gatewayImageProvider.generateImage({
        prompt: data.prompt,
        model: resolved.model,
        size: "1024x1024",
      });
      return { ok: true as const, url, model: resolved.model ?? null };
    } catch (error) {
      return {
        ok: false as const,
        error: error instanceof Error ? error.message : "The image demo failed. Try again.",
      };
    }
  });
