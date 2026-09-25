import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "list_conversations",
  title: "List chats",
  description: "List the signed-in user's recent chat conversations.",
  inputSchema: { limit: z.number().int().min(1).max(100).optional().describe("Max rows (default 20).") },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ limit }, ctx) => {
    const { data, error } = await supabaseForUser(ctx)
      .from("conversations")
      .select("id, title, updated_at")
      .order("updated_at", { ascending: false })
      .limit(limit ?? 20);
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const conversations = (data ?? []).map((c) => ({ id: c.id, title: c.title, updated_at: c.updated_at }));
    return {
      content: [{ type: "text", text: JSON.stringify(conversations) }],
      structuredContent: { conversations },
    };
  },
});
