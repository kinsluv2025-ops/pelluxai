import { ProviderError, isProviderCoolingDown, noteProviderFailure, readProviderSettings, resolveStoredKey } from "@/lib/ai/providers.server";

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

const GEMINI_IMAGE_MODELS = ["gemini-3.1-flash-image", "gemini-2.5-flash-image"] as const;

/**
 * True when a provider failed for reasons another key could survive: no quota,
 * no credit, rejected/blocked credentials, or upstream outage.
 */
function shouldFailOver(status: number, message: string) {
  if ([401, 402, 403, 404, 429].includes(status) || status >= 500) return true;
  return /quota|billing|credit|rate limit|exceeded|not configured|no image/i.test(message);
}

/** A sentinel the fallback chain understands, instead of a finished Response. */
class FailoverError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function geminiEdit(
  key: string,
  input: { file: File; extraFiles?: File[]; kind: MediaKind; prompt: string; size?: string; stream: boolean },
) {

  const files = [input.file, ...(input.extraFiles ?? [])];
  const parts: unknown[] = [
    {
      text:
        input.kind === "video"
          ? `Create one polished still image from this video. ${input.prompt}`
          : input.prompt + (input.size ? ` Output aspect/size: ${input.size}.` : ""),
    },
  ];
  for (const f of files) {
    parts.push({
      inline_data: { mime_type: f.type, data: Buffer.from(await f.arrayBuffer()).toString("base64") },
    });
  }
  const body = JSON.stringify({
    contents: [{ role: "user", parts }],
    generationConfig: { responseModalities: ["IMAGE", "TEXT"] },
  });

  let lastStatus = 502;
  let lastMessage = "Pellux AI could not complete this edit.";
  for (const model of GEMINI_IMAGE_MODELS) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key }, body },
    );
    const json = (await res.json().catch(() => null)) as {
      candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> } }>;
      error?: { message?: string };
    } | null;
    if (!res.ok) {
      lastStatus = res.status;
      lastMessage = json?.error?.message
        ? `Pellux AI: ${json.error.message}`
        : lastMessage;
      if (res.status === 404 || res.status === 429 || res.status >= 500) continue;
      break;
    }
    const img = json?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
    if (!img?.data) {
      lastMessage = "Pellux AI returned no image. Try rewording the edit.";
      continue;
    }
    const headers = { "cache-control": "no-store" };
    if (input.stream) {
      const event = `event: image_edit.completed\ndata: ${JSON.stringify({ type: "image_edit.completed", b64_json: img.data })}\n\n`;
      return new Response(event, { headers: { ...headers, "content-type": "text/event-stream" } });
    }
    return new Response(JSON.stringify({ data: [{ b64_json: img.data }] }), {
      headers: { ...headers, "content-type": "application/json" },
    });
  }
  throw new FailoverError(lastMessage, lastStatus >= 500 ? 502 : lastStatus);
}

/** Direct OpenAI image editing with the owner's own OpenAI key. */
async function openAiEdit(
  key: string,
  input: { file: File; extraFiles?: File[]; prompt: string; size?: string; quality?: string; stream: boolean },
) {
  const body = new FormData();
  body.append("image[]", input.file, input.file.name);
  for (const extra of input.extraFiles ?? []) body.append("image[]", extra, extra.name);
  body.set("model", "gpt-image-2.5-sunburst");
  body.set("prompt", input.prompt);
  if (input.size) body.set("size", input.size);
  if (input.quality) body.set("quality", input.quality);

  const res = await fetch("https://api.openai.com/v1/images/edits", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body,
  });

  const json = (await res.json().catch(() => null)) as {
    data?: Array<{ b64_json?: string }>;
    error?: { message?: string };
  } | null;

  if (!res.ok || !json?.data?.[0]?.b64_json) {
    throw new FailoverError(
      json?.error?.message ? `Pellux AI: ${json.error.message}` : "Pellux AI returned no image.",
      res.ok ? 502 : res.status,
    );
  }

  const b64 = json.data[0].b64_json;
  if (input.stream) {
    const event = `event: image_edit.completed\ndata: ${JSON.stringify({ type: "image_edit.completed", b64_json: b64 })}\n\n`;
    return new Response(event, {
      headers: { "content-type": "text/event-stream", "cache-control": "no-store" },
    });
  }
  return new Response(JSON.stringify({ data: [{ b64_json: b64 }] }), {
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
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

  // Each key is tried in turn: a key that is out of quota, out of credit, or
  // rejected simply hands the job to the next one, so one working key is enough.
  const [geminiKey, openAiKey, gatewayKey] = await Promise.all([
    resolveStoredKey("gemini"),
    resolveStoredKey("openai"),
    resolveStoredKey("image", process.env["LOVABLE_API_KEY"] ?? ""),
  ]);

  const attempts: Array<{ label: string; run: () => Promise<Response> }> = [];
  if (geminiKey && !isProviderCoolingDown("gemini")) attempts.push({ label: "gemini", run: () => geminiEdit(geminiKey, input) });
  if (openAiKey && input.kind === "image")
    attempts.push({ label: "openai", run: () => openAiEdit(openAiKey, input) });
  if (gatewayKey) attempts.push({ label: "gateway", run: () => gatewayEdit(gatewayKey, input) });

  if (attempts.length === 0) throw new ProviderError("Image editing is not configured yet.", 503);

  let lastStatus = 502;
  let lastMessage = "Pellux AI could not complete this edit.";

  for (const attempt of attempts) {
    try {
      const res = await attempt.run();
      if (res.ok) return res;
      const text = await res.clone().text();
      if (!shouldFailOver(res.status, text)) return res;
      lastStatus = res.status;
      lastMessage = errorMessage(res.status, text);
      noteProviderFailure(attempt.label, res.status, text);
      console.error("[image] provider failed over", attempt.label, res.status);
    } catch (error) {
      const status = error instanceof FailoverError ? error.status : 502;
      const message = error instanceof Error ? error.message : lastMessage;
      if (!shouldFailOver(status, message)) throw error;
      lastStatus = status;
      lastMessage = message;
      noteProviderFailure(attempt.label, status, message);
      console.error("[image] provider failed over", attempt.label, status);
    }
  }

  return new Response(JSON.stringify({ error: lastMessage }), {
    status: lastStatus === 402 ? 402 : lastStatus >= 500 ? 502 : lastStatus,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

/** The shared Pellux AI gateway, used as the last resort. */
async function gatewayEdit(
  apiKey: string,
  input: {
    file: File;
    extraFiles?: File[];
    kind: MediaKind;
    prompt: string;
    size?: string;
    quality?: string;
    stream: boolean;
  },
) {
  if (input.kind === "image") {
    const body = new FormData();
    body.append("image[]", input.file, input.file.name);
    for (const extra of input.extraFiles ?? []) body.append("image[]", extra, extra.name);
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
