import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "list_generations",
  title: "List creations",
  description: "List the signed-in user's generated images and videos with status and links.",
  inputSchema: {
    type: z.enum(["image", "video"]).optional().describe("Filter by kind."),
    limit: z.number().int().min(1).max(100).optional().describe("Max rows (default 20)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ type, limit }, ctx) => {
    const db = supabaseForUser(ctx);
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: 'text', text: 'Sign-in required.' }], isError: true };
    if (!type || type === 'video') {
      const { refreshPendingVideos } = await import('@/lib/video-jobs.server');
      await refreshPendingVideos(db, userId, 5);
    }
    let q = db
      .from("generations")
      .select("id, type, prompt, status, output_url, created_at")
      .order("created_at", { ascending: false })
      .limit(limit ?? 20);
    if (type) q = q.eq("type", type);
    const { data, error } = await q;
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const { signVideoUrl } = await import("@/lib/video-link.server");
    const generations = await Promise.all((data ?? []).map(async (g) => ({
      id: g.id, type: g.type, prompt: g.prompt, status: g.status,
      output_url: g.type === "video"
        ? await signVideoUrl(g.output_url, g.id)
        : g.output_url && !g.output_url.startsWith("data:") ? g.output_url : null,
      created_at: g.created_at,
    })));
    return {
      content: [{ type: "text", text: JSON.stringify(generations) }],
      structuredContent: { generations },
    };
  },
});
