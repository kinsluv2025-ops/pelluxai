import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

// Lets a project's app use AI with the owner's saved Lovable key. The key stays on the server;
// callers must be signed in to the project with a PelluxAuth session token.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: CORS });

const body = z.object({
  model: z.string().regex(/^[a-z0-9._/-]{3,80}$/).optional(),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant", "system"]), content: z.string().max(20000) }))
    .min(1)
    .max(50),
  stream: z.boolean().optional(),
  provider: z.enum(["lovable", "openai", "gemini", "grok"]).optional(),
});

const PROVIDERS = {
  lovable: { column: "lovable_api_key", url: "https://ai.gateway.lovable.dev/v1/chat/completions", model: "google/gemini-3.8-flash", label: "Lovable" },
  openai: { column: "openai_api_key", url: "https://api.openai.com/v1/chat/completions", model: "gpt-4o-mini", label: "OpenAI" },
  gemini: { column: "gemini_api_key", url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", model: "gemini-2.5-flash", label: "Google Gemini" },
  grok: { column: "grok_api_key", url: "https://api.x.ai/v1/chat/completions", model: "grok-3-mini", label: "Grok (xAI)" },
} as const;

const hits = new Map<string, number[]>();
function limited(key: string) {
  const now = Date.now();
  const arr = (hits.get(key) ?? []).filter((t) => now - t < 60_000);
  arr.push(now);
  hits.set(key, arr);
  return arr.length > 20;
}

export const Route = createFileRoute("/api/public/project-ai/$projectId/chat")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      POST: async ({ request, params }) => {
        const { projectId } = params;
        if (!z.string().uuid().safeParse(projectId).success) return json({ error: "not_found" }, 404);
        const parsed = body.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return json({ error: "invalid_body" }, 400);

        const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
        if (!token) return json({ error: "unauthorized" }, 401);
        const { getSessionUser } = await import("@/lib/project-auth.server");
        const user = await getSessionUser(projectId, token).catch(() => null);
        if (!user?.id) return json({ error: "unauthorized" }, 401);
        if (limited(`${projectId}:${user.id}`)) return json({ error: "rate_limited" }, 429);

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: row } = await (supabaseAdmin as any)
          .from("project_ai_keys")
          .select("lovable_api_key, openai_api_key, gemini_api_key, grok_api_key")
          .eq("project_id", projectId)
          .maybeSingle();
        // Use the requested provider, or the first saved key (Lovable, then OpenAI, then Gemini).
        const name = parsed.data.provider ?? (["lovable", "openai", "gemini", "grok"] as const).find((p) => row?.[PROVIDERS[p].column]) ?? "lovable";
        const cfg = PROVIDERS[name];
        const apiKey = row?.[cfg.column] as string | undefined;
        if (!apiKey) return json({ error: "no_key", message: `The project owner has not added a ${cfg.label} key yet.` }, 412);

        const upstream = await fetch(cfg.url, {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: parsed.data.model ?? cfg.model,
            // Callers may not supply system instructions; treat them as user text.
            messages: parsed.data.messages.map((m) =>
              m.role === "system" ? { role: "user" as const, content: m.content } : m,
            ),
            stream: Boolean(parsed.data.stream),
          }),
          signal: request.signal,
        }).catch(() => null);
        if (!upstream) return json({ error: "upstream_unreachable" }, 502);
        if (!upstream.ok) {
          await upstream.body?.cancel();
          const error = upstream.status === 429 ? "rate_limited" : upstream.status === 402 ? "out_of_credits" : upstream.status === 401 ? "invalid_key" : "upstream_error";
          return json({ error }, upstream.status === 401 ? 502 : upstream.status);
        }
        return new Response(upstream.body, {
          status: 200,
          headers: { ...CORS, "Content-Type": upstream.headers.get("Content-Type") ?? "application/json", "Cache-Control": "no-store" },
        });
      },
    },
  },
});
