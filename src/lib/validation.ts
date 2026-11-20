import { z } from "zod";

export const MAX_MESSAGE_CHARS = 16_000;
export const MAX_PROMPT_CHARS = 4_000;
export const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_PROJECT_BYTES = 20 * 1024 * 1024;
export const MAX_PROJECT_FILES = 120;

const FORBIDDEN_SEGMENTS = ["..", ".git", ".env", "node_modules"];

/** Safe, relative, POSIX-style project path. No traversal, no absolute paths. */
export function isSafePath(path: string): boolean {
  if (!path || path.length > 200) return false;
  if (path.startsWith("/") || /^[a-zA-Z]:/.test(path)) return false;
  if (!/^[a-zA-Z0-9._/\-]+$/.test(path)) return false;
  const segments = path.split("/");
  if (segments.some((s) => s === "" || FORBIDDEN_SEGMENTS.includes(s))) return false;
  return true;
}

export const safePathSchema = z.string().refine(isSafePath, "Invalid file path");

/**
 * Turns anything a person types into a usable project path:
 * trims, drops leading "./" or "/", collapses slashes and replaces
 * unsupported characters (spaces included) with a dash.
 */
export function normalizeProjectPath(raw: string): string {
  const cleaned = (raw ?? "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\.?\/+/, "")
    .replace(/\/{2,}/g, "/")
    .split("/")
    .filter((segment) => segment && segment !== "." && !FORBIDDEN_SEGMENTS.includes(segment))
    .map((segment) =>
      segment
        .replace(/\s+/g, "-")
        .replace(/[^a-zA-Z0-9._-]/g, "-")
        .replace(/-{2,}/g, "-"),
    )
    .join("/");
  return cleaned.slice(0, 200);
}

export const MAX_ATTACHMENTS = 10;
export const MAX_ATTACHMENT_TEXT_CHARS = 20_000;
export const MAX_ATTACHMENT_DATA_URL_CHARS = 2_800_000; // ~2 MB base64 image

/** Chat context attachments: inline images or extracted text only. */
export const chatAttachmentSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("image"),
    name: z.string().min(1).max(120),
    mimeType: z
      .string()
      .max(60)
      .regex(/^image\/(png|jpeg|jpg|webp|gif)$/, "Unsupported image type"),
    dataUrl: z
      .string()
      .max(MAX_ATTACHMENT_DATA_URL_CHARS)
      .regex(/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/, "Invalid image data"),
    /** Text extracted from the image by OCR, included in the model context. */
    ocrText: z.string().max(MAX_ATTACHMENT_TEXT_CHARS).optional(),
  }),
  z.object({
    kind: z.literal("text"),
    name: z.string().min(1).max(120),
    mimeType: z.string().max(60),
    text: z.string().min(1).max(MAX_ATTACHMENT_TEXT_CHARS),
  }),
]);

export type ChatAttachment = z.infer<typeof chatAttachmentSchema>;

export const chatMessageSchema = z.object({
  role: z.enum(["system", "user", "assistant"]),
  content: z.string().min(1).max(MAX_MESSAGE_CHARS),
});

export const chatRequestSchema = z.object({
  conversationId: z.string().uuid().nullable().optional(),
  messages: z.array(chatMessageSchema).min(1).max(60),
  model: z.string().max(80).optional(),
  attachments: z.array(chatAttachmentSchema).max(MAX_ATTACHMENTS).optional(),
});


export const imageRequestSchema = z.object({
  prompt: z.string().min(1).max(MAX_PROMPT_CHARS),
  negativePrompt: z.string().max(MAX_PROMPT_CHARS).optional(),
  model: z.string().max(80).optional(),
  size: z.string().max(20).optional(),
  count: z.number().int().min(1).max(4).optional(),
  provider: z.enum(["auto", "openai", "gemini", "gateway"]).optional(),
});

export const videoRequestSchema = z.object({
  prompt: z.string().min(1).max(MAX_PROMPT_CHARS),
  model: z.string().max(80).optional(),
  durationSeconds: z.number().int().min(1).max(30).optional(),
  aspectRatio: z.string().max(12).optional(),
  // Optional starting image or video: a public https URL or an uploaded data URL.
  sourceUrl: z
    .string()
    .max(8_000_000)
    .refine(
      (value) => /^https:\/\//i.test(value) || /^data:(image|video)\//i.test(value),
      "Use a link starting with https:// or upload a file.",
    )
    .optional(),
  sourceKind: z.enum(["image", "video"]).optional(),
  // Long videos: several clips in a row that play back as one video.
  seriesId: z.string().uuid().optional(),
  part: z.number().int().min(1).max(40).optional(),
  parts: z.number().int().min(1).max(40).optional(),
});

export const fileOperationSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("CREATE_FILE"), path: safePathSchema, content: z.string() }),
  z.object({ type: z.literal("UPDATE_FILE"), path: safePathSchema, content: z.string() }),
  z.object({ type: z.literal("DELETE_FILE"), path: safePathSchema }),
  z.object({ type: z.literal("RENAME_FILE"), path: safePathSchema, newPath: safePathSchema }),
]);

export type FileOperation = z.infer<typeof fileOperationSchema>;

export const generatedProjectSchema = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(500).optional().default(""),
  files: z
    .array(z.object({ path: safePathSchema, content: z.string().max(MAX_FILE_BYTES) }))
    .min(1)
    .max(MAX_PROJECT_FILES),
});

export function assertProjectSize(files: Array<{ content: string }>) {
  const total = files.reduce((n, f) => n + f.content.length, 0);
  if (total > MAX_PROJECT_BYTES) throw new Error("Project exceeds the maximum allowed size.");
}

/** Extract the first JSON object from a model response (handles code fences). */
export function extractJson(text: string): unknown {
  const candidates: string[] = [];
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced?.[1]) candidates.push(fenced[1]);
  candidates.push(text);
  for (const raw of candidates) {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start === -1 || end <= start) continue;
    const slice = raw.slice(start, end + 1);
    try {
      return JSON.parse(slice);
    } catch {
      // Tolerate trailing commas, a common model formatting slip.
      try {
        return JSON.parse(slice.replace(/,\s*([}\]])/g, "$1"));
      } catch {
        /* try next candidate */
      }
    }
  }
  throw new Error("The AI response was not valid JSON.");
}
