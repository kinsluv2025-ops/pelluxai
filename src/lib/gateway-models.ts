/** Models offered by the Pellux AI Gateway (OpenAI-compatible). */
export const GATEWAY_MODELS = ["pellux-1", "pellux-1-fast"] as const;

export const GATEWAY_CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, x-api-key",
};

type Part = string | Array<{ type?: string; text?: string }> | null | undefined;

/** Flattens OpenAI-style message content to plain text. */
export function flattenContent(content: Part): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((p) => (p?.type === "text" || !p?.type ? (p?.text ?? "") : "")).join("\n");
}
