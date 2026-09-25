import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "create_project",
  title: "Create project",
  description: "Create a new empty One Click AI project for the signed-in user.",
  inputSchema: {
    name: z.string().trim().min(1).max(120).describe("Project name."),
    description: z.string().trim().max(1000).optional().describe("Optional description."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async ({ name, description }, ctx) => {
    const { data, error } = await supabaseForUser(ctx)
      .from("projects")
      .insert({ user_id: ctx.getUserId()!, name, description: description ?? null })
      .select("id, name, description, updated_at")
      .single();
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const project = { id: data.id, name: data.name, description: data.description, updated_at: data.updated_at };
    return { content: [{ type: "text", text: `Created project ${project.name}` }], structuredContent: { project } };
  },
});
