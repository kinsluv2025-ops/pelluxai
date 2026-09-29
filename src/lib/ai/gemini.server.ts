import type { ChatMessage } from "@/lib/ai/types";

/** Chat on the user's own Google Gemini key (GEMINI_API_KEY, server-side only). */
const MODELS = ["gemini-3.8-flash", "gemini-3.5-flash", "gemini-2.5-flash"] as const;
const BASE = "https://generativelanguage.googleapis.com/v1beta/models";

export class GeminiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

type Part = { text: string } | { inline_data: { mime_type: string; data: string } };

function toParts(content: ChatMessage["content"]): Part[] {
  if (typeof content === "string") return [{ text: content }];
  return content.flatMap((p): Part[] => {
    if (p.type === "text") return [{ text: p.text }];
    const m = /^data:([^;]+);base64,(.+)$/.exec(p.image_url.url);
    return m ? [{ inline_data: { mime_type: m[1]!, data: m[2]! } }] : [];
  });
}

function callModel(model: string, body: string, key: string) {
  return fetch(`${BASE}/${model}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body,
  });
}

export async function geminiChat(messages: ChatMessage[], systemInstruction: string) {
  // An admin-saved Gemini key (Admin → Providers) wins over the stored secret.
  const { resolveStoredKey } = await import("@/lib/ai/providers.server");
  const key = await resolveStoredKey("gemini", process.env["GEMINI_API_KEY"]);
  if (!key) {
    throw new GeminiError("Chat isn't set up yet: add a Pellux Chat key in Admin → Providers.", 503);
  }
  const extraSystem = messages
    .filter((m) => m.role === "system")
    .map((m) => (typeof m.content === "string" ? m.content : ""))
    .filter(Boolean);
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: [systemInstruction, ...extraSystem].join("\n\n") }] },
    contents: messages
      .filter((m) => m.role !== "system")
      .map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: toParts(m.content) })),
  });

  for (const model of MODELS) {
    // One retry: a dropped connection to Google should not surface as a hard failure.
    let res: Response;
    try {
      res = await callModel(model, body, key);
    } catch {
      try {
        res = await callModel(model, body, key);
      } catch {
        throw new GeminiError("Could not reach Pellux AI. Please try again.", 502);
      }
    }
    const isLast = model === MODELS[MODELS.length - 1];
    // Missing model, overloaded model or a Google-side hiccup: fall through to the next model.
    if (!isLast && (res.status === 404 || res.status === 429 || res.status >= 500)) continue;
    if (res.status === 429) throw new GeminiError("Pellux AI limit reached. Try again later.", 429);
    const json = (await res.json().catch(() => null)) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      error?: { message?: string };
    } | null;
    if (!res.ok) {
      const reason = json?.error?.message ?? "Pellux AI request failed.";
      throw new GeminiError(
        res.status === 400 || res.status === 403 ? `Pellux AI rejected the request: ${reason}` : reason,
        res.status >= 500 ? 502 : res.status,
      );
    }
    const reply = (json?.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
    if (!reply.trim()) throw new GeminiError("Pellux AI returned an empty reply.", 502);
    return { reply, model };
  }
  throw new GeminiError("No Pellux AI model is available for this key.", 502);
}
