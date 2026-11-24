import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from '../supabase';

/**
 * Starts a video render on the Pellux AI backend and returns the job id.
 * Rendering is far longer than an MCP call may block, so this tool only
 * queues the job; `list_generations` reports the finished video.
 */
export default defineTool({
  name: "generate_video",
  title: "Generate video",
  description:
    "Queue a video render with Pellux AI. Returns a job id; poll list_generations for the finished video.",
  inputSchema: {
    prompt: z.string().trim().min(1).max(4000).describe("What the video should show."),
    durationSeconds: z.number().int().min(1).max(30).optional().describe("Clip length (default 5)."),
    aspectRatio: z.enum(["16:9", "9:16", "1:1"]).optional().describe("Default 16:9."),
    model: z.string().max(80).optional().describe('Optional video model; otherwise uses the configured default.'),
    sourceUrl: z
      .string()
      .url()
      .startsWith("https://")
      .optional()
      .describe("Optional https image to animate from."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  handler: async ({ prompt, durationSeconds, aspectRatio, sourceUrl, model }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Sign-in required." }], isError: true };

    try {
      const supabase = supabaseForUser(ctx);
      const { isSuspended, SUSPENDED_MESSAGE } = await import('@/lib/active-user.server');
      if (await isSuspended(supabase, userId)) throw new Error(SUSPENDED_MESSAGE);
      const { startVideoJob } = await import('@/lib/video-jobs.server');
      const result = await startVideoJob({ prompt, durationSeconds: durationSeconds ?? 5,
        aspectRatio: aspectRatio ?? '16:9', ...(model ? { model } : {}),
        ...(sourceUrl ? { sourceUrl, sourceKind: 'image' } : {}),
      }, { supabase, userId });
      if (!result.ok) return { content: [{ type: 'text', text: result.error }], isError: true,
        structuredContent: { retryAfterMs: 'retryAfterMs' in result ? result.retryAfterMs : null } };
      return {
        content: [
          {
            type: "text",
            text: `Video queued (status ${result.job.status}). Check list_generations for the finished clip.`,
          },
        ],
        structuredContent: { id: result.job.id, jobId: result.job.job_id, status: result.job.status },
      };
    } catch (e) {
      return {
        content: [{ type: "text", text: e instanceof Error ? e.message : "Video job failed." }],
        isError: true,
      };
    }
  },
});
