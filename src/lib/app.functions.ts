import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActiveUser } from "@/lib/active-user.server";
import {
  extractJson,
  fileOperationSchema,
  generatedProjectSchema,
  imageRequestSchema,
  videoRequestSchema,
  assertProjectSize,
  isSafePath,
  normalizeProjectPath,
  safePathSchema,
  MAX_FILE_BYTES,
  MAX_PROJECT_FILES,
  MAX_ATTACHMENT_DATA_URL_CHARS,
  MAX_ATTACHMENT_TEXT_CHARS,
} from "@/lib/validation";
import { categorizeVideoError } from "@/lib/video-errors";
import { generationOutputUrl } from "@/lib/generation-media";
import {
  FILE_BLOCK_FORMAT,
  NEW_PROJECT_BLOCK_FORMAT,
  looksLikeFileBlocks,
  parseFileBlocks,
} from "@/lib/file-blocks";

/** Reads repaired files from either the plain-text file format or older JSON replies. */
function parseRepairFiles(raw: string): Map<string, string> {
  if (looksLikeFileBlocks(raw)) {
    const map = new Map<string, string>();
    for (const op of parseFileBlocks(raw).operations)
      if (op.type === "CREATE_FILE" || op.type === "UPDATE_FILE") map.set(op.path, op.content);
    return map;
  }
  const fixed = z
    .object({ files: z.array(z.object({ path: z.string(), content: z.string() })) })
    .parse(extractJson(raw));
  return new Map(fixed.files.map((f) => [f.path, f.content]));
}

/** New-project reply → { name, description, files }, tolerating older JSON replies. */
function parseGeneratedProject(raw: string): unknown {
  if (!looksLikeFileBlocks(raw)) return extractJson(raw);
  const b = parseFileBlocks(raw);
  if (b.incomplete.length)
    throw new Error(
      `Pellux AI's reply was cut off before it finished ${b.incomplete.join(", ")}. Nothing was saved. Try a simpler description.`,
    );
  return {
    name: (b.name || "New App").slice(0, 80),
    description: b.description.slice(0, 500),
    files: b.operations.flatMap((op) =>
      op.type === "CREATE_FILE" || op.type === "UPDATE_FILE" ? [{ path: op.path, content: op.content }] : [],
    ),
  };
}

/* ---------------------------------------------------------------- helpers */

function fail(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

function friendly(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : fallback;
  // Never leak credentials or raw provider internals to the client.
  return message.length > 300 ? fallback : message;
}

/* ---------------------------------------------------------- conversations */

export const listConversations = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("conversations")
      .select("id, title, model, updated_at")
      .order("updated_at", { ascending: false })
      .limit(100);
    fail(error);
    return data ?? [];
  });

export const createConversation = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { title?: string; model?: string }) =>
    z.object({ title: z.string().max(120).optional(), model: z.string().max(80).optional() }).parse(
      input,
    ),
  )
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("conversations")
      .insert({
        user_id: context.userId,
        title: data.title || "New conversation",
        model: data.model ?? null,
      })
      .select("id, title, model, updated_at")
      .single();
    fail(error);
    return row!;
  });

export const renameConversation = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { id: string; title: string }) =>
    z.object({ id: z.string().uuid(), title: z.string().min(1).max(120) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("conversations")
      .update({ title: data.title })
      .eq("id", data.id);
    fail(error);
    return { ok: true };
  });

export const deleteConversation = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("conversations").delete().eq("id", data.id);
    fail(error);
    return { ok: true };
  });

export const listMessages = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .inputValidator((input: { conversationId: string }) =>
    z.object({ conversationId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase
      .from("messages")
      .select("id, role, content, created_at")
      .eq("conversation_id", data.conversationId)
      .order("created_at", { ascending: true });
    fail(error);
    return rows ?? [];
  });

export const saveMessage = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { conversationId: string; role: string; content: string }) =>
    z
      .object({
        conversationId: z.string().uuid(),
        // System instructions are server-owned; callers may only save user/assistant turns.
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(16_000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("messages")
      .insert({
        conversation_id: data.conversationId,
        user_id: context.userId,
        role: data.role,
        content: data.content,
      })
      .select("id, role, content, created_at")
      .single();
    fail(error);
    await context.supabase
      .from("conversations")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", data.conversationId);
    return row!;
  });

export const deleteMessagesFrom = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { conversationId: string; createdAt: string }) =>
    z.object({ conversationId: z.string().uuid(), createdAt: z.string() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("messages")
      .delete()
      .eq("conversation_id", data.conversationId)
      .gte("created_at", data.createdAt);
    fail(error);
    return { ok: true };
  });

/* ------------------------------------------------------------- generation */

export const getProviderStatus = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async () => {
  const { providerStatus, readProviderSettings } = await import("@/lib/ai/providers.server");
  // Only configured/enabled status and model ids — never key material.
  const status = providerStatus();
  const settings = await readProviderSettings();
  return {
    text: { ...status.text, ...settings.text, defaultModel: settings.text.default_model ?? status.text.defaultModel },
    image: { ...status.image, ...settings.image, defaultModel: settings.image.default_model ?? status.image.defaultModel },
    video: { ...status.video, ...settings.video, defaultModel: settings.video.default_model ?? status.video.defaultModel },
  };
});

/** OCR for chat image attachments — extracted text is added to the context. */
export const extractImageText = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { dataUrl: string; name?: string }) =>
    z
      .object({
        dataUrl: z
          .string()
          .max(MAX_ATTACHMENT_DATA_URL_CHARS)
          .regex(
            /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/,
            "Invalid image data",
          ),
        name: z.string().max(120).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { generateTextOnce } = await import("@/lib/ai/providers.server");
    const { enforceRateLimit } = await import("@/lib/api-guard.server");
    enforceRateLimit("ocr", context.userId);
    try {
      const text = await generateTextOnce([
        {
          role: "system",
          content:
            "You are an OCR engine. Transcribe all readable text in the image, preserving line breaks and reading order. Reply with the transcription only. If there is no readable text, reply exactly with NO_TEXT.",
        },
        {
          role: "user",
          content: [
            { type: "text", text: "Transcribe the text in this image." },
            { type: "image_url", image_url: { url: data.dataUrl } },
          ],
        },
      ]);
      const cleaned = text.trim();
      if (!cleaned || /^NO_TEXT$/i.test(cleaned)) return { text: "" };
      return { text: cleaned.slice(0, MAX_ATTACHMENT_TEXT_CHARS) };
    } catch (error) {
      // OCR is an enhancement: never block sending the message.
      return { text: "", error: friendly(error, "Text extraction failed.") };
    }
  });

export const generateImage = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: unknown) => imageRequestSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { gatewayImageProvider, resolveProvider } = await import("@/lib/ai/providers.server");
    const { enforceRateLimit } = await import("@/lib/api-guard.server");
    const { spendCredits, refundCredits } = await import("@/lib/credits.server");
    enforceRateLimit("image", context.userId);
    const resolvedImage = await resolveProvider("image", data.model);

    const count = data.count ?? 1;
    const results: Array<{ id: string; url: string }> = [];
    // One charge per picture requested.
    for (let i = 0; i < count; i++) await spendCredits(context.userId, "image");

    for (let i = 0; i < count; i++) {
      try {
        const { url } = await gatewayImageProvider.generateImage({
          prompt: data.prompt,
          model: resolvedImage.model,
          size: data.size,
          negativePrompt: data.negativePrompt,
          provider: data.provider,
        });
        const { data: row, error } = await context.supabase
          .from("generations")
          .insert({
            user_id: context.userId,
            type: "image",
            provider: gatewayImageProvider.id,
            model: resolvedImage.model ?? null,
            prompt: data.prompt,
            status: "completed",
            output_url: url,
            metadata: { size: data.size ?? null, negativePrompt: data.negativePrompt ?? null },
          })
          .select("id, output_url")
          .single();
        fail(error);
        if (!row) throw new Error("Could not save this image.");
        results.push({ id: row.id, url: generationOutputUrl(row.id, url) ?? "" });
      } catch (error) {
        // Give back the credits for every picture that never got made.
        for (let left = i; left < count; left++) await refundCredits(context.userId, "image");
        await context.supabase.from("error_logs").insert({
          user_id: context.userId,
          service: "image",
          severity: "error",
          message: friendly(error, "Image generation failed."),
        });
        throw new Error(friendly(error, "Image generation failed."));
      }
    }

    void context.supabase.from("api_usage").insert({
      user_id: context.userId,
      provider: gatewayImageProvider.id,
      model: resolvedImage.model ?? null,
      operation: "image",
    });

    return results;
  });

export const saveEditedImage = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: unknown) =>
    z
      .object({
        prompt: z.string().min(1).max(4_000),
        outputUrl: z.string().min(1).max(14_000_000),
        sourceKind: z.enum(["image", "video"]),
        sourceName: z.string().min(1).max(160),
        size: z.string().max(20).optional(),
        quality: z.string().max(20).optional(),
        model: z.string().max(80),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("generations")
      .insert({
        user_id: context.userId,
        type: "image",
        provider: "lovable-ai-gateway",
        model: data.model,
        prompt: data.prompt,
        status: "completed",
        output_url: data.outputUrl,
        metadata: {
          source: "studio-edit",
          sourceKind: data.sourceKind,
          sourceName: data.sourceName,
          size: data.size ?? null,
          quality: data.quality ?? null,
        },
      })
      .select("id, output_url")
      .single();
    fail(error);
    void context.supabase.from("api_usage").insert({
      user_id: context.userId,
      provider: "lovable-ai-gateway",
      model: data.model,
      operation: "image-edit",
    });
    return row ? { ...row, output_url: generationOutputUrl(row.id, row.output_url) } : row;
  });

export const listGenerations = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .inputValidator((input: { type?: "image" | "video" }) =>
    z.object({ type: z.enum(["image", "video"]).optional() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    let query = context.supabase
      .from("generations")
      // Image rows hold megabytes of inline data; never pull it in a list (it times out).
      .select(
        data.type === "video"
          ? "id, type, provider, model, prompt, status, output_url, metadata, created_at"
          : "id, type, provider, model, prompt, status, metadata, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(60);
    if (data.type) query = query.eq("type", data.type);
    const { data: rawRows, error } = await query;
    fail(error);
    const rows = ((rawRows ?? []) as unknown as Array<Record<string, unknown> & { id: string; type: string; status: string; output_url?: string | null }>).map((row) => ({
      ...row,
      output_url:
        row.output_url !== undefined
          ? row.output_url
          : row.type === "image" && row.status === "completed"
            ? "data:"
            : null,
    })) as unknown as Array<{ id: string; type: string; provider: string | null; model: string | null; prompt: string; status: string; output_url: string | null; metadata: Record<string, string | number | boolean | null> | null; created_at: string }>;
    // Keep the full saved image intact; deliver its bytes separately through an
    // owner-authenticated raw route, below the server-function output limit.
    const { signVideoUrl } = await import("@/lib/video-link.server");
    return Promise.all((rows ?? []).map(async (row) => ({
      ...row,
      output_url: await signVideoUrl(generationOutputUrl(row.id, row.output_url)),
    })));
  });

export const deleteGeneration = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("generations").delete().eq("id", data.id);
    fail(error);
    return { ok: true };
  });

export const createVideoJob = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: unknown) => videoRequestSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { videoProvider, resolveProvider } = await import("@/lib/ai/providers.server");
    const { enforceRateLimit } = await import("@/lib/api-guard.server");
    const { spendCredits, refundCredits, InsufficientCreditsError } = await import(
      "@/lib/credits.server"
    );
    const { RateLimitError } = await import("@/lib/rate-limit.server");
    // A deferred clip has not spent credits or reached the provider. The studio
    // can safely wait and submit this same part without replaying earlier parts.
    try {
      enforceRateLimit("video", context.userId);
    } catch (error) {
      if (error instanceof RateLimitError) {
        return { ok: false as const, error: error.message, retryAfterMs: error.retryAfterMs };
      }
      throw error;
    }
    if (!videoProvider.isConfigured()) {
      // Honest configuration state — reported, never thrown, so the page stays up.
      return {
        ok: false as const,
        error: "Video generation is not set up yet. Add a video provider key in Admin → Providers.",
      };
    }
    try {
      await spendCredits(context.userId, "video");
    } catch (error) {
      if (error instanceof InsufficientCreditsError) {
        return { ok: false as const, error: error.message };
      }
      throw error;
    }
    const resolvedVideo = await resolveProvider("video", data.model);
    let job: { id: string; status: string };
    try {
      const { seriesId: _s, part, parts, ...request } = data;
      const providerPrompt =
        parts && parts > 1
          ? `${data.prompt}\n\n(This is part ${part} of ${parts} of one continuous video. Keep the same subjects, style and setting, and continue smoothly from the previous part.)`
          : data.prompt;
      job = await videoProvider.createVideo({
        ...request,
        prompt: providerPrompt,
        // Only the first part starts from the uploaded photo or clip.
        ...(part && part > 1 ? { sourceUrl: undefined, sourceKind: undefined } : {}),
        model: resolvedVideo.model,
      });
    } catch (error) {
      await refundCredits(context.userId, "video");
      const message = friendly(error, "Video job could not be created.");
      await context.supabase.from("error_logs").insert({
        user_id: context.userId,
        service: "video",
        severity: "error",
        message,
      });
      return { ok: false as const, error: message };
    }
    void context.supabase.from("api_usage").insert({
      user_id: context.userId,
      provider: videoProvider.id,
      model: resolvedVideo.model ?? null,
      operation: "video",
    });
    const { data: row, error } = await context.supabase
      .from("generations")
      .insert({
        user_id: context.userId,
        type: "video",
        provider: videoProvider.id,
        model: resolvedVideo.model ?? null,
        prompt: data.prompt,
        status: job.status,
        job_id: job.id,
        metadata: {
          durationSeconds: data.durationSeconds,
          aspectRatio: data.aspectRatio,
          attempts: 1,
          // Only remember links; uploaded files are too large to store here.
          sourceKind: data.sourceUrl ? (data.sourceKind ?? "image") : null,
          sourceUrl: data.sourceUrl?.startsWith("https://") ? data.sourceUrl : null,
          seriesId: data.seriesId ?? null,
          part: data.part ?? null,
          parts: data.parts ?? null,
        },
      })
      .select("id, status, job_id")
      .single();
    fail(error);
    return { ok: true as const, job: row! };
  });

/** A job is considered stuck (and retried) if it never settles in this window. */
const VIDEO_JOB_TIMEOUT_MS = 10 * 60_000;
/** Automatic retries performed by the system before the job is marked failed. */
const VIDEO_MAX_AUTO_RETRIES = 2;

type VideoMeta = Record<string, string | number | boolean | null>;

/** Re-submits the same prompt to the provider and points the row at the new job. */
async function restartVideoJob(
  supabase: any,
  row: {
    id: string;
    prompt: string | null;
    model: string | null;
    metadata: VideoMeta | null;
  },
  reason: string,
  automatic: boolean,
) {
  const { videoProvider } = await import("@/lib/ai/providers.server");
  const meta: VideoMeta = { ...(row.metadata ?? {}) };
  const attempts = Number(meta["attempts"] ?? 1);
  try {
    const job = await videoProvider.createVideo({
      prompt: row.prompt ?? "",
      model: row.model ?? undefined,
      durationSeconds: Number(meta["durationSeconds"] ?? 5),
      aspectRatio: String(meta["aspectRatio"] ?? "16:9"),
    } as never);
    const next: VideoMeta = {
      ...meta,
      attempts: attempts + 1,
      lastError: reason,
      errorCategory: categorizeVideoError(reason),
      lastRetryAt: new Date().toISOString(),
      lastRetryAutomatic: automatic,
    };
    await supabase
      .from("generations")
      .update({ job_id: job.id, status: job.status || "pending", output_url: null, metadata: next as never })
      .eq("id", row.id);
    return { id: row.id, status: job.status || "pending", output_url: null, metadata: next };
  } catch (error) {
    const next: VideoMeta = {
      ...meta,
      lastError: friendly(error, reason),
      errorCategory: categorizeVideoError(friendly(error, reason)),
      failedAt: new Date().toISOString(),
    };
    await supabase
      .from("generations")
      .update({ status: "failed", metadata: next as never })
      .eq("id", row.id);
    return { id: row.id, status: "failed", output_url: null, metadata: next };
  }
}

export const getVideoJobStatus = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { videoProvider } = await import("@/lib/ai/providers.server");
    const { enforceRateLimit } = await import("@/lib/api-guard.server");
    enforceRateLimit("videoStatus", context.userId);
    const { data: rawRow, error } = await context.supabase
      .from("generations")
      .select("id, job_id, status, output_url, prompt, model, metadata, created_at")
      .eq("id", data.id)
      .single();
    fail(error);
    const row = rawRow as unknown as {
      id: string;
      job_id: string | null;
      status: string;
      output_url: string | null;
      prompt: string | null;
      model: string | null;
      metadata: VideoMeta | null;
      created_at: string;
    };
    if (!row?.job_id || !videoProvider.isConfigured()) return row;

    const meta: VideoMeta = { ...(row.metadata ?? {}) };
    const attempts = Number(meta["attempts"] ?? 1);

    let status: { id: string; status: string; url?: string | undefined };
    try {
      status = await videoProvider.getVideoStatus(row.job_id);
    } catch (pollError) {
      // Transient provider/network problem — surface it without losing the job.
      const pollMessage = friendly(pollError, "Provider unreachable.");
      const next: VideoMeta = {
        ...meta,
        lastPollError: pollMessage,
        pollErrorCategory: categorizeVideoError(pollMessage),
      };
      await context.supabase.from("generations").update({ metadata: next as never }).eq("id", row.id);
      return { ...row, metadata: next };
    }

    const failed = status.status === "failed";
    const settled = failed || status.status === "completed";
    const stale =
      !settled && Date.now() - new Date(row.created_at).getTime() > VIDEO_JOB_TIMEOUT_MS;

    if ((failed || stale) && attempts <= VIDEO_MAX_AUTO_RETRIES) {
      // Automatic recovery: resubmit the same prompt to the provider.
      return {
        ...row,
        ...(await restartVideoJob(
          context.supabase,
          row,
          failed ? "Provider reported a failed job." : "Job timed out before the provider finished.",
          true,
        )),
      };
    }

    const next: VideoMeta = {
      ...meta,
      lastPollError: null,
      ...(failed || stale
        ? {
            lastError: failed
              ? "Provider reported a failed job."
              : "Job timed out before the provider finished.",
            errorCategory: failed ? "provider_failure" : "timeout",
            failedAt: new Date().toISOString(),
          }
        : {}),
    };
    const finalStatus = stale ? "failed" : status.status;
    await context.supabase
      .from("generations")
      .update({ status: finalStatus, output_url: status.url ?? null, metadata: next as never })
      .eq("id", data.id);
    const { signVideoUrl } = await import("@/lib/video-link.server");
    return { ...row, status: finalStatus, output_url: await signVideoUrl(status.url ?? null), metadata: next };
  });

/** Manual "try again" from Video Studio — resets attempts and resubmits. */
export const retryVideoJob = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { videoProvider } = await import("@/lib/ai/providers.server");
    const { enforceRateLimit } = await import("@/lib/api-guard.server");
    enforceRateLimit("video", context.userId);
    if (!videoProvider.isConfigured()) throw new Error("Video generation is not configured yet.");
    const { data: rawRow, error } = await context.supabase
      .from("generations")
      .select("id, prompt, model, metadata")
      .eq("id", data.id)
      .single();
    fail(error);
    const row = rawRow as unknown as {
      id: string;
      prompt: string | null;
      model: string | null;
      metadata: VideoMeta | null;
    };
    return restartVideoJob(
      context.supabase,
      { ...row, metadata: { ...(row.metadata ?? {}), attempts: 1 } },
      "Manual retry requested.",
      false,
    );
  });

/* ------------------------------------------------------------------- code */

const codeActions = ["generate", "explain", "debug", "refactor", "tests", "readme"] as const;

export const codeAssist = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator(
    (input: { action: string; instruction?: string; code?: string; filename?: string }) =>
      z
        .object({
          action: z.enum(codeActions),
          instruction: z.string().optional(),
          code: z.string().max(60_000).optional(),
          filename: z.string().max(200).optional(),
        })
        .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { generateTextOnce } = await import("@/lib/ai/providers.server");
    const { enforceRateLimit } = await import("@/lib/api-guard.server");
    enforceRateLimit("code", context.userId);

    const task: Record<(typeof codeActions)[number], string> = {
      generate: "Write the requested code. Return code with a short explanation.",
      explain: "Explain what this code does, clearly and concisely.",
      debug: "Find bugs in this code and give a corrected version.",
      refactor: "Refactor this code for clarity and maintainability.",
      tests: "Write thorough unit tests for this code.",
      readme: "Write a README.md for this code/project.",
    };

    try {
      const content = await generateTextOnce([
        {
          role: "system",
          content:
            "You are Pellux AI's coding assistant. Be precise and practical. Use fenced code blocks with language tags.",
        },
        {
          role: "user",
          content: [
            task[data.action],
            data.filename ? `File: ${data.filename}` : "",
            data.instruction ? `Request: ${data.instruction}` : "",
            data.code ? `Code:\n\`\`\`\n${data.code}\n\`\`\`` : "",
          ]
            .filter(Boolean)
            .join("\n\n"),
        },
      ]);
      void context.supabase.from("api_usage").insert({
        user_id: context.userId,
        provider: "lovable-ai-gateway",
        operation: `code:${data.action}`,
      });
      return { content };
    } catch (error) {
      throw new Error(friendly(error, "The coding assistant is unavailable right now."));
    }
  });

/* --------------------------------------------------------------- projects */

export const listProjects = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("projects")
      .select("id, name, description, icon_url, banner_url, updated_at")
      .order("updated_at", { ascending: false });
    fail(error);
    return data ?? [];
  });

export const getProject = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: project, error } = await context.supabase
      .from("projects")
      .select("id, name, description, icon_url, updated_at")
      .eq("id", data.id)
      .single();
    fail(error);
    const { data: files, error: filesError } = await context.supabase
      .from("project_files")
      .select("id, path, content, updated_at")
      .eq("project_id", data.id)
      .order("path");
    fail(filesError);
    return { project: project!, files: files ?? [] };
  });

export const createProject = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { name: string; description?: string }) =>
    z.object({ name: z.string().min(1).max(80), description: z.string().max(500).optional() }).parse(
      input,
    ),
  )
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("projects")
      .insert({
        user_id: context.userId,
        name: data.name,
        description: data.description ?? null,
      })
      .select("id, name, description, updated_at")
      .single();
    fail(error);
    return row!;
  });

export const updateProject = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { id: string; name: string; description?: string | null; iconUrl?: string | null; bannerUrl?: string | null }) =>
    z
      .object({
        id: z.string().uuid(),
        name: z.string().trim().min(1).max(80),
        description: z.string().max(500).nullable().optional(),
        iconUrl: z
          .string()
          .max(200_000)
          .refine((v) => /^data:image\/(png|jpeg|webp);base64,/.test(v) || /^https:\/\//.test(v), "Use an image file or https link.")
          .nullable()
          .optional(),
        bannerUrl: z
          .string()
          .max(600_000)
          .refine((v) => /^data:image\/(png|jpeg|webp);base64,/.test(v) || /^https:\/\//.test(v), "Use an image file or https link.")
          .nullable()
          .optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("projects")
      .update({
        name: data.name,
        description: data.description?.trim() || null,
        ...(data.iconUrl !== undefined ? { icon_url: data.iconUrl } : {}),
        ...(data.bannerUrl !== undefined ? { banner_url: data.bannerUrl } : {}),
      })
      .eq("id", data.id)
      .select("id, name, description, icon_url, updated_at")
      .single();
    fail(error);
    return row!;
  });

export const deleteProject = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("projects").delete().eq("id", data.id);
    fail(error);
    return { ok: true };
  });

async function snapshotVersion(
  supabase: { from: (t: string) => any },
  userId: string,
  projectId: string,
  description: string,
) {
  const { data: files } = await supabase
    .from("project_files")
    .select("path, content")
    .eq("project_id", projectId);
  const { data: last } = await supabase
    .from("project_versions")
    .select("version_number")
    .eq("project_id", projectId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  const versionNumber = (last?.version_number ?? 0) + 1;
  const { data: version } = await supabase
    .from("project_versions")
    .insert({
      project_id: projectId,
      user_id: userId,
      version_number: versionNumber,
      description,
    })
    .select("id")
    .single();
  if (version && files?.length) {
    await supabase.from("project_version_files").insert(
      files.map((f: { path: string; content: string }) => ({
        version_id: version.id,
        user_id: userId,
        path: f.path,
        content: f.content,
      })),
    );
  }
}

/** AI turns a description into STRUCTURED FILES — never shell commands. */
export const generateProject = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { prompt: string; projectId?: string; buildId?: string }) =>
    z.object({ prompt: z.string().min(4).max(40_000), projectId: z.string().uuid().optional(), buildId: z.string().uuid().optional() }).parse(
      input,
    ),
  )
  .handler(async ({ data, context }) => {
    const { generateTextOnce } = await import("@/lib/ai/providers.server");
    // Live progress for a new project: the page polls this run's text while the AI writes.
    let onText: ((t: string) => void) | undefined;
    let finishLive: (status: string) => Promise<void> = async () => {};
    if (data.buildId && data.projectId) {
      const { data: owned } = await context.supabase.from("projects").select("id").eq("id", data.projectId).eq("user_id", context.userId).maybeSingle();
      if (!owned) throw new Error("Project not found.");
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const buildId = data.buildId;
      // Track only a brand-new run; an existing id (someone else's build) makes the insert fail and we skip live updates.
      const { error: runErr } = await (supabaseAdmin as any).from("project_build_runs").insert({ id: buildId, project_id: data.projectId, user_id: context.userId, held: 0, status: "running" });
      if (runErr) throw new Error("Could not start this build. Please try again.");
      let last = 0; let timer: ReturnType<typeof setTimeout> | null = null; let text = "";
      const push = () => { last = Date.now(); timer = null;
        void (supabaseAdmin as any).from("project_build_runs").update({ live_text: text.slice(-20_000), live_updated_at: new Date().toISOString() }).eq("id", buildId).eq("user_id", context.userId).eq("project_id", data.projectId).then(() => {}, () => {}); };
      onText = (t) => { text = t; if (!timer) timer = setTimeout(push, Math.max(0, 900 - (Date.now() - last))); };
      finishLive = async (status) => { if (timer) clearTimeout(timer);
        await (supabaseAdmin as any).from("project_build_runs").update({ status, live_text: text.slice(-20_000) }).eq("id", buildId).eq("user_id", context.userId).eq("project_id", data.projectId).then(() => {}, () => {}); };
    }
    try {
    const { enforceRateLimit } = await import("@/lib/api-guard.server");
    const { assertBuilderEnabled, builderControlsFrom } = await import("@/lib/builder-controls");
    const { readSettingsBlob } = await import("@/lib/pricing.server");
    assertBuilderEnabled(builderControlsFrom(await readSettingsBlob()));
    enforceRateLimit("project", context.userId);

    const raw = await generateTextOnce([
      {
        role: "system",
        content:
          `You build complete, working, polished web apps. The NAME is a short human title (2-4 words, Title Case, no dashes). Build a static site: index.html at the root plus your own CSS/JS files linked with relative paths (e.g. <link rel="stylesheet" href="styles.css">, <script src="app.js"></script> at the end of <body>); every file you link must be included. Use plain JavaScript (no ES module imports between your own files, no build step); CDN libraries via https <script> tags are fine. Every button and form must actually work, the layout must be responsive on phones, and every file must be COMPLETE - never "..." placeholders. Never include shell commands, binaries, secrets, or absolute paths.\n\n${NEW_PROJECT_BLOCK_FORMAT}`,
      },
      { role: "user", content: data.prompt },
    ], "google/gemini-3.8-flash", undefined, onText);

    let parsed;
    try {
      parsed = generatedProjectSchema.parse(parseGeneratedProject(raw));
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("Pellux AI")) throw error;
      throw new Error("Pellux AI returned an invalid project structure. Try rephrasing.");
    }
    assertProjectSize(parsed.files);

    // Pre-save validation: repair broken or truncated files once before anything is saved.
    const { checkSyntax } = await import("@/lib/code-syntax");
    const brokenFiles = () =>
      parsed.files.flatMap((f) => {
        const err = checkSyntax(f.path, f.content);
        return err ? [{ ...f, error: err }] : [];
      });
    let broken = brokenFiles();
    if (broken.length) {
      try {
        const repairRaw = await generateTextOnce(
          [
            {
              role: "system",
              content:
                `You repair broken source files. Return the COMPLETE corrected file for each path.\n\n${FILE_BLOCK_FORMAT}`,
            },
            {
              role: "user",
              content: `App request: ${data.prompt.slice(0, 2_000)}\n\n${broken
                .map((b) => `--- ${b.path}\nError: ${b.error}\n${b.content}`)
                .join("\n\n")}`,
            },
          ],
          "google/gemini-3.8-flash",
        );
        const fixMap = parseRepairFiles(repairRaw);
        parsed.files = parsed.files.map((f) => (fixMap.has(f.path) ? { ...f, content: fixMap.get(f.path)! } : f));
      } catch (error) {
        console.error("[generate] repair failed", error instanceof Error ? error.message : "");
      }
      broken = brokenFiles();
      if (broken.length)
        throw new Error(
          `Pellux AI wrote broken code in ${broken.map((b) => b.path).join(", ")}. Nothing was saved — please try again.`,
        );
    }

    let projectId = data.projectId;
    if (!projectId) {
      const { data: row, error } = await context.supabase
        .from("projects")
        .insert({
          user_id: context.userId,
          name: parsed.name,
          description: parsed.description || null,
        })
        .select("id")
        .single();
      fail(error);
      projectId = row!.id;
    } else {
      await snapshotVersion(context.supabase as any, context.userId, projectId, "Before generation");
    }

    for (const f of parsed.files) {
      let content = f.content.split("__PELLUX_PROJECT_ID__").join(projectId!);
      if (f.path === "index.html" && !content.includes("pellux-auth.js")) {
        const tag = `<script src="https://pelluxai.com/pellux-auth.js" data-project="${projectId}"></script>`;
        content = /<\/head>/i.test(content) ? content.replace(/<\/head>/i, `${tag}\n</head>`) : `${tag}\n${content}`;
      }
      const file = { ...f, content };
      const { error } = await context.supabase.from("project_files").upsert(
        {
          project_id: projectId,
          user_id: context.userId,
          path: file.path,
          content: file.content,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "project_id,path" },
      );
      fail(error);
    }

    await snapshotVersion(context.supabase as any, context.userId, projectId!, "AI generation");

    void context.supabase.from("api_usage").insert({
      user_id: context.userId,
      provider: "lovable-ai-gateway",
      operation: "project-generate",
    });

    if (data.buildId && data.projectId && parsed.name) {
      await context.supabase.from("projects").update({ name: parsed.name, description: parsed.description || null }).eq("id", projectId!);
    }
    await finishLive("done");
    return { projectId: projectId!, name: parsed.name, fileCount: parsed.files.length };
    } catch (error) {
      await finishLive("failed");
      throw error;
    }
  });

/** Stop is explicit; closing a page alone must not cancel a background build. */
export const cancelProjectBuild = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { projectId: string; buildId: string }) =>
    z.object({ projectId: z.string().uuid(), buildId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: owned } = await context.supabase.from("projects").select("id")
      .eq("id", data.projectId).eq("user_id", context.userId).maybeSingle();
    if (!owned) throw new Error("Project not found.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: status, error } = await supabaseAdmin.rpc("cancel_project_build", {
      _id: data.buildId, _project: data.projectId, _user: context.userId,
    });
    fail(error);
    return { cancelled: status === "cancelled", status };
  });

/** AI proposes structured file operations, with durable cancellation and atomic auto-apply. */
export const proposeProjectChanges = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator(
    (input: { projectId: string; buildId?: string; instruction: string; tier?: "fast" | "deep"; plan?: string; freeFix?: boolean; escalate?: boolean; autoApply?: boolean; images?: string[] }) =>
      z
        .object({
          autoApply: z.boolean().optional(),
          projectId: z.string().uuid(),
          buildId: z.string().uuid().optional(),
          instruction: z.string().min(2),
          tier: z.enum(["fast", "deep"]).optional(),
          plan: z.string().max(8_000).optional(),
          freeFix: z.boolean().optional(),
          escalate: z.boolean().optional(),
          images: z.array(z.string().regex(/^data:image\/(png|jpe?g|webp|gif);base64,/).max(6_000_000)).max(4).optional(),
        })
        .parse(input),
  )
  .handler(async ({ data, context }) => {
    // The build keeps running and saving even if the page is closed mid-request.
    const { keepAlive } = await import("@/lib/background.server");
    return keepAlive((async () => {
    const { data: owner } = await context.supabase.from("projects").select("id")
      .eq("id", data.projectId).eq("user_id", context.userId).maybeSingle();
    if (!owner) throw new Error("Project not found.");
    const buildId = data.buildId ?? crypto.randomUUID();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { generateTextOnce } = await import("@/lib/ai/providers.server");
    const { assertBuilderEnabled, builderControlsFrom } = await import("@/lib/builder-controls");
    const { readSettingsBlob } = await import("@/lib/pricing.server");
    const controls = builderControlsFrom(await readSettingsBlob());
    assertBuilderEnabled(controls);
    const { data: files } = await context.supabase
      .from("project_files")
      .select("path, content")
      .eq("project_id", data.projectId);

    // Files named in the request (e.g. an error message) go first with full content so fixes see the real code.
    const instr = data.instruction.toLowerCase();
    const mentioned = (p: string) => {
      const base = p.split("/").pop()!.toLowerCase();
      const stem = base.replace(/\.[^.]+$/, "");
      return instr.includes(p.toLowerCase()) || instr.includes(base) || (stem.length > 3 && instr.includes(stem));
    };
    const ordered = [...(files ?? [])].sort((a, b) => Number(mentioned(b.path)) - Number(mentioned(a.path)));
    // Send whole files when the project fits, so the AI never mistakes a cut-short file for a broken one.
    const shown = ordered.slice(0, 60);
    const fitsWhole = shown.reduce((n, f) => n + Math.min(f.content.length, 60_000), 0) <= 240_000;
    const context_ = shown
      .map((f) => {
        const limit = mentioned(f.path) || fitsWhole ? 60_000 : 12_000;
        const note = f.content.length > limit ? "\n[file continues — shortened here]" : "";
        return `--- ${f.path}\n${f.content.slice(0, limit)}${note}`;
      })
      .join("\n\n");

    const model = data.escalate || data.tier === "deep" ? "google/gemini-3.1-pro-preview" : "google/gemini-3.8-flash";
    // Builds cost credits: Fast uses the chat price, Deep thinking the sandbox price.
    const { getCreditRules } = await import("@/lib/credits.server");
    const creditAction = data.escalate || data.tier === "deep" ? ("sandbox" as const) : ("chat" as const);
    const rules = await getCreditRules();
    // "Try to fix" on an error is free (Fast tier, short error-only request) up to a daily allowance.
    const { FREE_FIX_DAILY_LIMIT, isFreeFixRequest } = await import("@/lib/free-fix");
    let free = false;
    if (data.freeFix && !data.escalate && !data.plan && data.tier !== "deep" && isFreeFixRequest(data.instruction)) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: ok } = await (supabaseAdmin as any).rpc("claim_free_fix", { _user_id: context.userId, _limit: FREE_FIX_DAILY_LIMIT });
      free = ok === true;
    }
    // Fast builds hold the top micro-credit price, then settle to the real size of the change.
    const { buildCreditCost, BUILD_HOLD } = await import("@/lib/build-cost.js");
    const micro = creditAction === "chat";
    const held = free ? 0 : micro ? BUILD_HOLD : (rules.costs[creditAction] ?? 1);
    let creditsSpent = held;
    let balanceAfter: number | null = null;
    try {
      const { data: started, error } = await supabaseAdmin.rpc("start_project_build", {
        _id: buildId, _project: data.projectId, _user: context.userId,
        _held: held, _allow_free: true, _free_fix: free,
      });
      fail(error);
      const start = started as { status: string; balance?: number };
      if (start.status === "cancelled") {
        if (free) await supabaseAdmin.rpc("release_free_fix", { _user_id: context.userId });
        throw new Error("Build stopped.");
      }
      balanceAfter = start.balance ?? null;
    } catch (error) {
      return {
        ok: false as const,
        error: error instanceof Error ? error.message : "Not enough credits.",
        summary: "",
        operations: [],
        creditsSpent: 0,
        balanceAfter: null,
        filesRead: (files ?? []).length,
        model,
      };
    }
    const { watchBuildCancellation } = await import("@/lib/build-cancellation.server");
    const cancellation = watchBuildCancellation(async () => {
      const { data: run, error } = await supabaseAdmin.from("project_build_runs")
        .select("status").eq("id", buildId).eq("user_id", context.userId).single();
      fail(error);
      return run?.status !== "running";
    });
    const fail_ = async (error: string) => {
      const { error: refundError } = await supabaseAdmin.rpc("cancel_project_build", {
        _id: buildId, _project: data.projectId, _user: context.userId, _failed: true,
      });
      fail(refundError);
      return { ok: false as const, error, summary: "", operations: [], creditsSpent: 0, balanceAfter, filesRead: (files ?? []).length, model };
    };
    try {
    await cancellation.checkpoint();
    let raw: string;
    const buildMessages = [
      {
        role: "system",
        content:
          `You modify an existing project. Change only what is needed and only include files you change. Always return the COMPLETE file content for every file you update, never "..." placeholders. When fixing an error: read the error carefully, locate the exact file and line, check imports/exports and missing files, fix the root cause, and create any missing file that is imported. When you update a stylesheet, keep every existing rule that the markup still uses (header, nav, buttons, hero, cards, layout) and add new rules alongside them - never replace a stylesheet with only the new styles; every className you use must have matching CSS. Never emit shell commands or absolute paths.\n\n${FILE_BLOCK_FORMAT}`,
      },
      {
        role: "user",
        content: (data.images?.length
          ? [
              { type: "text", text: `Project files:\n${context_}\n\nRequest (the owner attached ${data.images.length} picture(s) — follow their layout, colors, text and details closely, or fix any error they show): ${data.instruction}${data.plan ? `\n\nFollow this approved plan:\n${data.plan}` : ""}` },
              ...data.images.map((url) => ({ type: "image_url", image_url: { url } })),
            ]
          : `Project files:\n${context_}\n\nRequest: ${data.instruction}${data.plan ? `\n\nFollow this approved plan:\n${data.plan}` : ""}`) as any,
      },
    ] as const;
    try {
      // Hybrid order: the project's own keys first, then platform keys if the admin allows it.
      const keys = await import("@/lib/project-ai-keys.server");
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: owned } = await context.supabase.from("projects").select("id").eq("id", data.projectId).eq("user_id", context.userId).maybeSingle();
      const { data: row } = owned
        ? await (supabaseAdmin as any)
            .from("project_ai_keys")
            .select("openai_api_key, gemini_api_key, grok_api_key, lovable_api_key")
            .eq("project_id", data.projectId)
            .maybeSingle()
        : { data: null };
      let result: string | null = null;
      // Live build text: save what the AI has written so far about once a second, so the chat can show it.
      let liveLast = 0;
      let liveTimer: ReturnType<typeof setTimeout> | null = null;
      let liveText = "";
      const pushLive = () => {
        liveLast = Date.now();
        liveTimer = null;
        void (supabaseAdmin as any).from("project_build_runs")
          .update({ live_text: liveText.slice(-20_000), live_updated_at: new Date().toISOString() })
          .eq("id", buildId).then(() => {}, () => {});
      };
      const onText = (t: string) => {
        liveText = t;
        if (liveTimer) return;
        liveTimer = setTimeout(pushLive, Math.max(0, 900 - (Date.now() - liveLast)));
      };
      // Escalated fix (same issue unfixed after 3 tries): Lovable AI key first, if the admin allows Lovable.
      if (data.escalate && controls.providers.lovable) {
        const { data: cred } = await (supabaseAdmin as any).from("provider_credentials").select("api_key").eq("kind", "lovable").maybeSingle();
        const lovableKey = (row?.lovable_api_key as string | undefined) || (cred?.api_key as string | undefined) || process.env["LOVABLE_API_KEY"] || "";
        if (lovableKey) {
          try {
            await cancellation.checkpoint();
            result = await keys.projectKeyText("lovable", lovableKey, [...buildMessages], model, cancellation.signal, onText);
          } catch (error) {
            console.error("[build] escalated lovable fix failed over", error instanceof Error ? error.message : "");
          }
        }
      }
      for (const provider of keys.BUILD_ORDER) {
        await cancellation.checkpoint();
        if (result !== null) break;
        if (!controls.providers[provider]) continue;
        let key = row?.[keys.PROJECT_KEY_COLUMNS[provider]] as string | null | undefined;
        // xAI: use the admin's platform Grok key when the project has none.
        if (!key && provider === "grok" && (await keys.getBuilderFallback())) {
          const { resolveStoredKey } = await import("@/lib/ai/providers.server");
          key = await resolveStoredKey("grok");
        }
        if (!key) continue;
        try {
          result = await keys.projectKeyText(provider, key, [...buildMessages], model, cancellation.signal, onText);
          break;
        } catch (error) {
          console.error("[build] project key failed over", provider, error instanceof Error ? error.message : "");
        }
      }
      if (result === null) {
        if (!(await keys.getBuilderFallback()))
          throw new Error("This project has no working AI key and platform keys are turned off. Add a key in Settings → Advanced.");
        await cancellation.checkpoint();
        result = await generateTextOnce([...buildMessages], model, cancellation.signal, onText);
      }
      if (liveTimer) { clearTimeout(liveTimer); pushLive(); }
      raw = result;
    } catch (error) {
      return await fail_(error instanceof Error ? error.message : "The AI provider could not complete this request.");
    }

    let parsed: { summary: string; operations: unknown[] };
    let cutOff: string[] = [];
    try {
      if (looksLikeFileBlocks(raw)) {
        const blocks = parseFileBlocks(raw);
        parsed = { summary: blocks.summary, operations: blocks.operations };
        cutOff = blocks.incomplete;
      } else {
        const j = z
          .object({ summary: z.string().default(""), operations: z.array(z.unknown()) })
          .parse(extractJson(raw));
        parsed = { summary: j.summary, operations: j.operations };
      }
    } catch {
      parsed = { summary: "", operations: [] };
    }
    parsed.summary = parsed.summary.slice(0, 600);
    parsed.operations = parsed.operations.slice(0, 40);
    if (!parsed.operations.length)
      return fail_(
        cutOff.length
          ? `Pellux AI's reply was cut off before it finished ${cutOff.join(", ")}. Nothing was changed. Try asking for a smaller change.`
          : "Pellux AI's reply couldn't be read, so nothing was changed. Please send your request again.",
      );
    if (cutOff.length)
      parsed.summary = `${parsed.summary}\n\nSkipped ${cutOff.join(", ")} because the reply was cut off.`.trim();

    let operations = parsed.operations.flatMap((op) => {
      const r = fileOperationSchema.safeParse(op);
      return r.success ? [r.data] : [];
    });

    // Pre-save validation: catch broken or truncated files and ask the AI to repair them once.
    const { checkSyntax } = await import("@/lib/code-syntax");
    const findBroken = () =>
      operations.flatMap((op) => {
        if (op.type !== "CREATE_FILE" && op.type !== "UPDATE_FILE") return [];
        const err = checkSyntax(op.path, (op as { content: string }).content);
        return err ? [{ path: op.path, error: err, content: (op as { content: string }).content }] : [];
      });
    let broken = findBroken();
    for (let pass = 0; pass < 3 && broken.length; pass++) {
      await cancellation.checkpoint();
      try {
        const repairRaw = await generateTextOnce(
          [
            {
              role: "system",
              content:
                `You repair broken source files. Return the COMPLETE corrected file for each path.\n\n${FILE_BLOCK_FORMAT}`,
            },
            {
              role: "user",
              content: `Original request: ${data.instruction}\n\n${broken
                .map((b) => `--- ${b.path}\nError: ${b.error}\n${b.content}`)
                .join("\n\n")}`,
            },
          ],
          model,
          cancellation.signal,
        );
        const fixMap = parseRepairFiles(repairRaw);
        operations = operations.map((op) =>
          (op.type === "CREATE_FILE" || op.type === "UPDATE_FILE") && fixMap.has(op.path)
            ? ({ ...op, content: fixMap.get(op.path)! } as typeof op)
            : op,
        );
      } catch (error) {
        console.error("[build] repair failed", error instanceof Error ? error.message : "");
      }
      broken = findBroken();
    }
    {
      if (broken.length) {
        // Drop still-broken files so they never overwrite working code.
        const bad = new Set(broken.map((b) => b.path));
        operations = operations.filter((op) => !bad.has(op.path));
        if (!operations.length)
          return fail_(
            `Pellux AI produced broken code in ${broken.map((b) => b.path).join(", ")} and couldn't repair it. Nothing was changed and your credits were refunded.`,
          );
        parsed.summary = `${parsed.summary}\n\nSkipped ${broken.length} file(s) that failed a syntax check: ${[...bad].join(", ")}.`.trim();
      }
    }
    await cancellation.checkpoint();
    assertProjectSize(operations.flatMap((op) => op.type === "CREATE_FILE" || op.type === "UPDATE_FILE" ? [{ path: op.path, content: op.content }] : []));
    creditsSpent = free ? 0 : micro ? buildCreditCost(operations as { type: string; path: string; content?: string }[]) : held;
    const { data: finished, error: finishError } = await supabaseAdmin.rpc("finish_project_build", {
      _id: buildId, _user: context.userId, _operations: operations,
      _apply: Boolean(data.autoApply), _cost: creditsSpent,
      _description: `AI build: ${data.instruction}`.slice(0, 200),
    });
    fail(finishError);
    const finish = finished as { status: string; balance?: number };
    if (finish.status === "cancelled") return await fail_("Build stopped.");
    balanceAfter = finish.balance ?? balanceAfter;
    await context.supabase.from("api_usage").insert({ user_id: context.userId, provider: "project-builder", operation: "project-change" });
    // Save on the server so the build finishes even if the page is closed mid-build.
    let applied = false;
    if (data.autoApply && operations.length) {
      applied = true;
      void (await import("@/lib/notify.server")).notifyUser(context.userId, "build", "Build finished",
        `${operations.length} file(s) updated in your project.`, `/projects/${data.projectId}`);
    }
    return {
      applied,
      ok: true as const,
      error: null,
      summary: parsed.summary,
      operations,
      creditsSpent,
      balanceAfter,
      freeFix: free,
      filesRead: (files ?? []).length,
      model,
    };
    } catch (error) {
      return await fail_(error instanceof Error ? error.message : "Could not finish the build.");
    } finally { cancellation.close(); }
    })());
  });

/** How many free "Try to fix" error repairs the signed-in user has left today. */
export const getFreeFixStatus = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    const { FREE_FIX_DAILY_LIMIT } = await import("@/lib/free-fix");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const day = new Date().toISOString().slice(0, 10);
    const { data } = await (supabaseAdmin as any)
      .from("free_fix_usage")
      .select("used")
      .eq("user_id", context.userId)
      .eq("day", day)
      .maybeSingle();
    const used = Number(data?.used ?? 0);
    return { limit: FREE_FIX_DAILY_LIMIT, left: Math.max(0, FREE_FIX_DAILY_LIMIT - used) };
  });

/** Saves build file changes as a new version; shared by the manual apply and server-side auto-apply. */
async function saveOperations(context: { supabase: any; userId: string }, data: { projectId: string; operations: z.infer<typeof fileOperationSchema>[]; description?: string | undefined }) {
    await snapshotVersion(
      context.supabase as any,
      context.userId,
      data.projectId,
      data.description || "Before applied changes",
    );

    const skipped: string[] = [];
    for (const op of data.operations) {
      if (op.type === "DELETE_FILE") {
        const { error } = await context.supabase
          .from("project_files")
          .delete()
          .eq("project_id", data.projectId)
          .eq("path", op.path);
        fail(error);
      } else if (op.type === "RENAME_FILE") {
        const { error } = await context.supabase
          .from("project_files")
          .update({ path: op.newPath, updated_at: new Date().toISOString() })
          .eq("project_id", data.projectId)
          .eq("path", op.path);
        fail(error);
      } else {
        if (op.content.length > MAX_FILE_BYTES) throw new Error(`${op.path} is too large.`);
        const { checkSyntax } = await import("@/lib/code-syntax");
        if (checkSyntax(op.path, op.content)) {
          skipped.push(op.path);
          continue;
        }
        const { error } = await context.supabase.from("project_files").upsert(
          {
            project_id: data.projectId,
            user_id: context.userId,
            path: op.path,
            content: op.content,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "project_id,path" },
        );
        fail(error);
      }
    }
    const applied = data.operations.length - skipped.length;
    if (applied > 0) {
      const { data: proj } = await (context.supabase as any).from("projects").select("name").eq("id", data.projectId).maybeSingle();
      await (await import("@/lib/notify.server")).notifyUser(
        context.userId,
        "build",
        "Build finished",
        `${applied} file${applied === 1 ? "" : "s"} updated in ${proj?.name ?? "your project"}${skipped.length ? ` (${skipped.length} skipped)` : ""}.`,
        `/projects/${data.projectId}`,
      );
    }
    return { ok: true, applied, skipped };
}

export const applyProjectChanges = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { projectId: string; operations: unknown[]; description?: string }) =>
    z
      .object({
        projectId: z.string().uuid(),
        operations: z.array(fileOperationSchema).min(1).max(MAX_PROJECT_FILES),
        description: z.string().max(200).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => saveOperations(context as any, data));

export const saveProjectFile = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { projectId: string; path: string; content: string }) =>
    z
      .object({
        projectId: z.string().uuid(),
        // Accept anything typed by a person, then clean it into a valid path.
        path: z
          .string()
          .transform(normalizeProjectPath)
          .refine(isSafePath, "Enter a file name like index.html"),
        content: z.string().max(MAX_FILE_BYTES),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("project_files").upsert(
      {
        project_id: data.projectId,
        user_id: context.userId,
        path: data.path,
        content: data.content,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "project_id,path" },
    );
    fail(error);
    return { ok: true };
  });

export const deleteProjectFile = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { projectId: string; path: string }) =>
    z.object({ projectId: z.string().uuid(), path: safePathSchema }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("project_files")
      .delete()
      .eq("project_id", data.projectId)
      .eq("path", data.path);
    fail(error);
    return { ok: true };
  });

export const renameProjectFile = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { projectId: string; path: string; newPath: string }) =>
    z
      .object({ projectId: z.string().uuid(), path: safePathSchema, newPath: safePathSchema })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("project_files")
      .update({ path: data.newPath, updated_at: new Date().toISOString() })
      .eq("project_id", data.projectId)
      .eq("path", data.path);
    fail(error);
    return { ok: true };
  });

export const listProjectVersions = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .inputValidator((input: { projectId: string }) =>
    z.object({ projectId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase
      .from("project_versions")
      .select("id, version_number, description, created_at")
      .eq("project_id", data.projectId)
      .order("version_number", { ascending: false })
      .limit(50);
    fail(error);
    return rows ?? [];
  });

/** Changes between the two newest saved versions, so the changes box survives leaving the page (and covers background builds). */
export const getLastBuildChanges = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .inputValidator((input: { projectId: string; versionId?: string }) => z.object({ projectId: z.string().uuid(), versionId: z.string().uuid().optional() }).parse(input))
  .handler(async ({ data, context }) => {
    let q = context.supabase
      .from("project_versions").select("id, version_number, description")
      .eq("project_id", data.projectId);
    if (data.versionId) {
      const { data: pick, error: pe } = await context.supabase.from("project_versions").select("version_number").eq("project_id", data.projectId).eq("id", data.versionId).maybeSingle();
      fail(pe);
      if (!pick) return { versionId: null as string | null, description: "", files: [] as { path: string; before: string; after: string; type: string }[] };
      q = q.lte("version_number", pick.version_number);
    }
    const { data: vs, error } = await q.order("version_number", { ascending: false }).limit(2);
    fail(error);
    if (!vs || vs.length < 1) return { versionId: null as string | null, description: "", files: [] as { path: string; before: string; after: string; type: string }[] };
    const load = async (vid: string) => {
      const { data: rows, error: e } = await context.supabase.from("project_version_files").select("path, content").eq("version_id", vid);
      fail(e);
      return new Map((rows ?? []).map((r: { path: string; content: string }) => [r.path, r.content ?? ""]));
    };
    const [after, before] = await Promise.all([load(vs[0]!.id), vs[1] ? load(vs[1].id) : Promise.resolve(new Map<string, string>())]);
    const out: { path: string; before: string; after: string; type: string }[] = [];
    for (const path of new Set([...before.keys(), ...after.keys()])) {
      const b = before.get(path), a = after.get(path);
      if (b === a) continue;
      const type = b === undefined ? "CREATE_FILE" : a === undefined ? "DELETE_FILE" : "UPDATE_FILE";
      const big = (b?.length ?? 0) + (a?.length ?? 0) > 200_000;
      out.push({ path, before: big ? "" : b ?? "", after: big ? "(file too large to show)" : a ?? "", type });
      if (out.length >= 40) break;
    }
    return { versionId: vs[0]!.id as string, description: vs[0]!.description ?? "", files: out };
  });

export const restoreProjectVersion = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { projectId: string; versionId: string }) =>
    z.object({ projectId: z.string().uuid(), versionId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: files, error } = await context.supabase
      .from("project_version_files")
      .select("path, content")
      .eq("version_id", data.versionId);
    fail(error);
    await snapshotVersion(context.supabase as any, context.userId, data.projectId, "Before restore");
    await context.supabase.from("project_files").delete().eq("project_id", data.projectId);
    if (files?.length) {
      const { error: insertError } = await context.supabase.from("project_files").insert(
        files.map((f) => ({
          project_id: data.projectId,
          user_id: context.userId,
          path: f.path,
          content: f.content,
        })),
      );
      fail(insertError);
    }
    return { ok: true };
  });

/* ------------------------------------------------------ profile and usage */

export const getProfile = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("profiles")
      .select("id, display_name, avatar_url, default_text_model, default_image_model, default_video_model")
      .eq("id", context.userId)
      .maybeSingle();
    fail(error);
    return data;
  });

export const updateProfile = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: Record<string, unknown>) =>
    z
      .object({
        display_name: z.string().max(80).nullable().optional(),
        avatar_url: z.string().url().max(500).nullable().optional(),
        default_text_model: z.string().max(80).nullable().optional(),
        default_image_model: z.string().max(80).nullable().optional(),
        default_video_model: z.string().max(80).nullable().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("profiles")
      .update(data as never)
      .eq("id", context.userId);
    fail(error);
    return { ok: true };
  });

export const getUsage = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .inputValidator((input: { days?: number }) =>
    z.object({ days: z.number().int().min(1).max(365).optional() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const days = data.days ?? 30;
    const since = new Date(Date.now() - days * 86_400_000).toISOString();
    const { data: rows, error } = await context.supabase
      .from("api_usage")
      .select("operation, provider, model, input_tokens, output_tokens, created_at")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(1000);
    fail(error);
    const { data: gens } = await context.supabase
      .from("generations")
      .select("id, type, provider, model, status, prompt, created_at")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(200);
    const usage = rows ?? [];
    return {
      days,
      total: usage.length,
      inputTokens: usage.reduce((n, r) => n + (r.input_tokens ?? 0), 0),
      outputTokens: usage.reduce((n, r) => n + (r.output_tokens ?? 0), 0),
      byOperation: usage.reduce<Record<string, number>>((acc, r) => {
        const key = r.operation ?? "other";
        acc[key] = (acc[key] ?? 0) + 1;
        return acc;
      }, {}),
      recent: usage.slice(0, 200),
      generations: (gens ?? []).map((g) => ({
        id: g.id,
        type: g.type,
        provider: g.provider,
        model: g.model,
        status: g.status,
        prompt: (g.prompt ?? "").slice(0, 140),
        created_at: g.created_at,
      })),
    };
  });


/** What the AI has written so far for a running build (owner only). */
export const getBuildLiveText = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { projectId: string; buildId: string }) =>
    z.object({ projectId: z.string().uuid(), buildId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: owned } = await context.supabase.from("projects").select("id")
      .eq("id", data.projectId).eq("user_id", context.userId).maybeSingle();
    if (!owned) throw new Error("Project not found.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: run } = await (supabaseAdmin as any).from("project_build_runs")
      .select("live_text, status").eq("id", data.buildId).eq("project_id", data.projectId)
      .eq("user_id", context.userId).maybeSingle();
    return { text: (run?.live_text as string | undefined) ?? "", status: (run?.status as string | undefined) ?? "pending" };
  });
