import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

/**
 * Starts a video render on the One Click AI backend and returns the job id.
 * Rendering is far longer than an MCP call may block, so this tool only
 * queues the job; `list_generations` reports the finished video.
 */
export default defineTool({
  name: "generate_video",
  title: "Generate video",
  description:
    "Queue a video render with One Click AI. Returns a job id; poll list_generations for the finished video.",
  inputSchema: {
    prompt: z.string().trim().min(1).max(4000).describe("What the video should show."),
    durationSeconds: z.number().int().min(1).max(30).optional().describe("Clip length (default 5)."),
    aspectRatio: z.enum(["16:9", "9:16", "1:1"]).optional().describe("Default 16:9."),
    sourceUrl: z
      .string()
      .url()
      .startsWith("https://")
      .optional()
      .describe("Optional https image to animate from."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  handler: async ({ prompt, durationSeconds, aspectRatio, sourceUrl }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Sign-in required." }], isError: true };

    const { enforceRateLimit } = await import("@/lib/api-guard.server");
    try {
      enforceRateLimit("video", userId);
    } catch (e) {
      return { content: [{ type: "text", text: (e as Error).message }], isError: true };
    }

    try {
      const { videoProvider, resolveProvider } = await import("@/lib/ai/providers.server");
      if (!videoProvider.isConfigured()) {
        return {
          content: [
            {
              type: "text",
              text: "Video generation is not set up yet. Add a video provider key in Admin → Providers.",
            },
          ],
          isError: true,
        };
      }
      const resolved = await resolveProvider("video");
      const duration = durationSeconds ?? 5;
      const ratio = aspectRatio ?? "16:9";
      const job = await videoProvider.createVideo({
        prompt,
        model: resolved.model,
        durationSeconds: duration,
        aspectRatio: ratio,
        ...(sourceUrl ? { sourceUrl, sourceKind: "image" as const } : {}),
      });

      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: row } = await supabaseAdmin
        .from("generations")
        .insert({
          user_id: userId,
          type: "video",
          provider: videoProvider.id,
          model: resolved.model ?? null,
          prompt,
          status: job.status,
          job_id: job.id,
          metadata: {
            durationSeconds: duration,
            aspectRatio: ratio,
            attempts: 1,
            sourceKind: sourceUrl ? "image" : null,
            sourceUrl: sourceUrl ?? null,
            source: "mcp",
          },
        })
        .select("id")
        .single();

      void supabaseAdmin.from("api_usage").insert({
        user_id: userId,
        provider: videoProvider.id,
        model: resolved.model ?? null,
        operation: "mcp-video",
      });

      const result = { id: row?.id ?? null, jobId: job.id, status: job.status };
      return {
        content: [
          {
            type: "text",
            text: `Video queued (status ${job.status}). Check list_generations for the finished clip.`,
          },
        ],
        structuredContent: result,
      };
    } catch (e) {
      return {
        content: [{ type: "text", text: e instanceof Error ? e.message : "Video job failed." }],
        isError: true,
      };
    }
  },
});
