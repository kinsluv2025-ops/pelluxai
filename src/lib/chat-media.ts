export type ChatMedia = { kind: "image" | "video"; id: string; prompt: string; url?: string };
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function encodeChatMedia(media: ChatMedia) {
  return `\u0060\u0060\u0060pellux-media\n${JSON.stringify(media)}\n\u0060\u0060\u0060`;
}
export function parseChatMedia(content: string): ChatMedia | null {
  const match = content.match(/^```pellux-media\n([\s\S]+)\n```$/);
  if (!match?.[1]) return null;
  try {
    const value: unknown = JSON.parse(match[1]);
    if (!value || typeof value !== "object") return null;
    const data = value as Record<string, unknown>;
    if ((data['kind'] !== 'image' && data['kind'] !== 'video') || typeof data['id'] !== 'string' || !UUID.test(data['id']) || typeof data['prompt'] !== 'string') return null;
    const url = data['url'];
    if (url !== undefined && (typeof url !== 'string' || !(/^https:\/\//.test(url) || /^\/api\/generations\/[a-f0-9-]+\/media$/i.test(url)))) return null;
    return { kind: data['kind'], id: data['id'], prompt: data['prompt'], ...(typeof url === 'string' ? { url } : {}) };
  } catch { return null; }
}
export function detectMediaIntent(text: string): "chat" | "image" | "video" {
  if (/^\s*(?:please\s+)?(?:create|generate|make|draw)\s+(?:(?:me|an?|the)\s+)*(?:\d+[ -]second\s+)?(?:video|clip|animation)\b/i.test(text)) return "video";
  if (/^\s*(?:please\s+)?(?:create|generate|make|draw)\s+(?:(?:me|an?|the)\s+)*(?:image|picture|photo|illustration)\b/i.test(text)) return "image";
  return "chat";
}