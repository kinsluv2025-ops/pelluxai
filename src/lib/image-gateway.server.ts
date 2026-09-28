import { ProviderError, readProviderSettings, resolveStoredKey } from "@/lib/ai/providers.server";

const BASE_URL = "https://ai.gateway.lovable.dev/v1";
export const IMAGE_EDIT_MODEL = "openai/gpt-image-2.5-sunburst";
export const VIDEO_EDIT_MODEL = "google/gemini-3.1-flash-image";

type MediaKind = "image" | "video";

function errorMessage(status: number, body: string) {
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string } | string; message?: string };
    if (typeof parsed.error === "string") return parsed.error;
    if (typeof parsed.error?.message === "string") return parsed.error.message;
    if (typeof parsed.message === "string") return parsed.message;
  } catch {
    // The upstream may return plain text.
  }
  if (status === 401) return "Image editing is not configured correctly.";
  if (status === 402) return "AI credits are required to continue.";
  if (status === 403) return "This image request is not allowed by the provider.";
  if (status === 429) return "Image editing is busy. Please wait a moment and try again.";
  return "The image provider could not complete this edit.";
}

async function checkedResponse(response: Response) {
  if (response.ok) return response;
  const message = errorMessage(response.status, await response.text());
  return new Response(JSON.stringify({ error: message }), {
    status: response.status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

async function fileDataUrl(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const data = Buffer.from(bytes).toString("base64");
  return `data:${file.type};base64,${data}`;
}

export async function editUploadedMedia(input: {
  file: File;
  extraFiles?: File[];
  kind: MediaKind;
  prompt: string;
  size?: string;
  quality?: string;
  stream: boolean;
}) {
  const settings = await readProviderSettings();
  if (!settings.image.enabled) throw new ProviderError("Image editing is currently disabled.", 503);
  const apiKey = await resolveStoredKey("image", process.env["LOVABLE_API_KEY"] ?? "");
  if (!apiKey) throw new ProviderError("Image editing is not configured yet.", 503);

  if (input.kind === "image") {
    const body = new FormData();
    body.append("image", input.file, input.file.name);
    for (const extra of input.extraFiles ?? []) body.append("image", extra, extra.name);
    body.set("model", IMAGE_EDIT_MODEL);
    body.set("prompt", input.prompt);
    if (input.size) body.set("size", input.size);
    if (input.quality) body.set("quality", input.quality);
    if (input.stream) {
      body.set("stream", "true");
      body.set("partial_images", "1");
    }
    return checkedResponse(
      await fetch(`${BASE_URL}/images/edits`, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}` },
        body,
      }),
    );
  }

  const mediaUrl = await fileDataUrl(input.file);
  return checkedResponse(
    await fetch(`${BASE_URL}/images/generations`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: VIDEO_EDIT_MODEL,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: input.prompt },
              { type: "video_url", video_url: { url: mediaUrl } },
            ],
          },
        ],
        modalities: ["image", "text"],
        ...(input.stream ? { stream: true } : {}),
      }),
    }),
  );
}