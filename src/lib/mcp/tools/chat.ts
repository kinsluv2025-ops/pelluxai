import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";

/** Connector-authorized assistant tool; independent of the public chat completions API. */
export default defineTool({
  name: "chat",
  title: "Ask Pellux AI",
  description: "Send a message to the Pellux AI assistant and get its reply.",
  inputSchema: {
    message: z.string().trim().min(1).max(16000).describe("What to ask."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  handler: async ({ message }, ctx) => {
    const userId = ctx.getUserId();
    if (!userId) return { content: [{ type: "text", text: "Sign-in required." }], isError: true };
    const { enforceRateLimit } = await import("@/lib/api-guard.server");
    try {
      enforceRateLimit("chat", userId);
    } catch (e) {
      return { content: [{ type: "text", text: (e as Error).message }], isError: true };
    }
    try {
      const { geminiChat } = await import("@/lib/ai/gemini.server");
      const { reply, model } = await geminiChat(
        [{ role: "user", content: message }],
        "You are Pellux AI, a helpful workspace assistant.",
      );
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      void supabaseAdmin
        .from("api_usage")
        .insert({ user_id: userId, provider: "gemini", model, operation: "mcp-chat" });
      return { content: [{ type: "text", text: reply }], structuredContent: { reply, model } };
    } catch (e) {
      return {
        content: [{ type: "text", text: e instanceof Error ? e.message : "AI unavailable." }],
        isError: true,
      };
    }
  },
});
