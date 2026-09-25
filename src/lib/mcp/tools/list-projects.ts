import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "list_projects",
  title: "List projects",
  description: "List the signed-in user's One Click AI projects, newest first.",
  inputSchema: { limit: z.number().int().min(1).max(100).optional().describe("Max rows (default 20).") },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ limit }, ctx) => {
    const { data, error } = await supabaseForUser(ctx)
      .from("projects")
      .select("id, name, description, updated_at")
      .order("updated_at", { ascending: false })
      .limit(limit ?? 20);
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const projects = (data ?? []).map((p) => ({
      id: p.id, name: p.name, description: p.description, updated_at: p.updated_at,
    }));
    return { content: [{ type: "text", text: JSON.stringify(projects) }], structuredContent: { projects } };
  },
});
