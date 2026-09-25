import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

/** Same backend as POST /api/public/v1/images; saves to the user's gallery. */
export default defineTool({
  name: "generate_image",
  title: "Generate image",
  description: "Create an image with One Click AI from a text prompt. Saved to the user's gallery.",
  inputSchema: {
    prompt: z.string().trim().min(1).max(4000).describe("Image description."),
    size: z.enum(["1024x1024", "1536x1024", "1024x1536"]).optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  handler: async ({ prompt, size }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Sign-in required." }], isError: true };
    const { enforceRateLimit } = await import("@/lib/api-guard.server");
    try {
      enforceRateLimit("image", userId);
    } catch (e) {
      return { content: [{ type: "text", text: (e as Error).message }], isError: true };
    }
    try {
      const { gatewayImageProvider, resolveProvider } = await import("@/lib/ai/providers.server");
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const resolved = await resolveProvider("image");
      const { url } = await gatewayImageProvider.generateImage({ prompt, model: resolved.model, size });
      const storedUrl = url.startsWith("data:") && url.length > 2_000_000 ? null : url;
      const { data: row } = await supabaseAdmin
        .from("generations")
        .insert({
          user_id: userId,
          type: "image",
          provider: gatewayImageProvider.id,
          model: resolved.model ?? null,
          prompt,
          status: "completed",
          output_url: storedUrl,
          metadata: { size: size ?? null, source: "mcp" },
        })
        .select("id")
        .single();
      void supabaseAdmin.from("api_usage").insert({
        user_id: userId,
        provider: gatewayImageProvider.id,
        model: resolved.model ?? null,
        operation: "mcp-image",
      });
      const isData = url.startsWith("data:");
      const content: Array<
        { type: "text"; text: string } | { type: "image"; data: string; mimeType: string }
      > = [{ type: "text", text: `Image created (id ${row?.id ?? "unsaved"}).${isData ? "" : ` ${url}`}` }];
      if (isData) {
        const [head, data] = url.split(",", 2);
        const mimeType = head?.match(/data:([^;]+)/)?.[1] ?? "image/png";
        if (data) content.push({ type: "image", data, mimeType });
      }
      return { content, structuredContent: { id: row?.id ?? null, url: isData ? null : url } };
    } catch (e) {
      return {
        content: [{ type: "text", text: e instanceof Error ? e.message : "Image generation failed." }],
        isError: true,
      };
    }
  },
});
