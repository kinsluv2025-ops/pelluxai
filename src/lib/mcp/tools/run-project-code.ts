import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

/** Runs a Pellux AI project's saved files in a sandbox and returns the preview URL. */
export default defineTool({
  name: "run_project_code",
  title: "Run project code",
  description:
    "Run a Pellux AI project's saved files in a live sandbox and return the preview URL and logs.",
  inputSchema: {
    projectId: z.string().uuid().describe("Project id from list_projects."),
    profile: z
      .enum(["static", "node", "vite"])
      .optional()
      .describe("Runtime: static site, Node.js, or Vite (default static)."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  handler: async ({ projectId, profile }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Sign-in required." }], isError: true };

    const supabase = supabaseForUser(ctx);
    const { data: files, error } = await supabase
      .from("project_files")
      .select("path, content")
      .eq("project_id", projectId);
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    if (!files?.length)
      return { content: [{ type: "text", text: "This project has no files to run." }], isError: true };

    const { enforceRateLimit } = await import("@/lib/api-guard.server");
    try {
      enforceRateLimit("project", userId);
    } catch (e) {
      return { content: [{ type: "text", text: (e as Error).message }], isError: true };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { activeSandboxProvider, createSandboxWithFailover, RUNTIME_PROFILES, SandboxError, primeSandboxCredentials } =
      await import("@/lib/sandbox/providers.server");
    await primeSandboxCredentials();
    const provider = activeSandboxProvider();
    const runtime = RUNTIME_PROFILES[profile ?? "static"];

    const { data: created } = await supabaseAdmin
      .from("sandboxes")
      .insert({ user_id: userId, project_id: projectId, provider: provider.id, status: "starting" })
      .select("id")
      .single();
    if (!created)
      return { content: [{ type: "text", text: "Could not start a sandbox." }], isError: true };

    try {
      const { provider: used, handle } = await createSandboxWithFailover({
        files: files.map((f) => ({ path: f.path, content: f.content })),
        startCommand: runtime.command,
        port: runtime.port,
      });
      await supabaseAdmin
        .from("sandboxes")
        .update({
          provider: used.id,
          external_id: handle.externalId,
          status: handle.status,
          preview_url: handle.previewUrl,
          logs: handle.logs.slice(0, 8000),
          expires_at: handle.expiresAt ?? null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", created.id);

      void supabaseAdmin.from("api_usage").insert({
        user_id: userId,
        provider: used.id,
        model: null,
        operation: "mcp-sandbox",
      });

      const result = {
        sandboxId: created.id,
        status: handle.status,
        previewUrl: handle.previewUrl ?? null,
        logs: handle.logs.slice(0, 4000),
      };
      return {
        content: [
          {
            type: "text",
            text: `Sandbox ${handle.status}. ${handle.previewUrl ? `Preview: ${handle.previewUrl}` : "No preview URL yet."}`,
          },
        ],
        structuredContent: result,
      };
    } catch (err) {
      const message =
        err instanceof SandboxError ? err.message : "The sandbox service is unavailable.";
      await supabaseAdmin
        .from("sandboxes")
        .update({ status: "failed", error: message, updated_at: new Date().toISOString() })
        .eq("id", created.id);
      return { content: [{ type: "text", text: message }], isError: true };
    }
  },
});
