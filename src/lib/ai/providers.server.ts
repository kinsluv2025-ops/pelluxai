// SECURITY: this module is server-only (*.server.ts is blocked from client
// bundles). Provider secrets are read from process.env at call time and never
// returned to the browser.
import type { ImageProvider, TextProvider, VideoProvider, ChatMessage } from "./types";
import {
  DEFAULT_IMAGE_MODEL,
  DEFAULT_TEXT_MODEL,
  DEFAULT_VIDEO_MODEL,
  IMAGE_MODELS,
  TEXT_MODELS,
  VIDEO_MODELS,
} from "./types";

/** Ignores admin defaults that point at models no longer offered. */
function knownModel(kind: "text" | "image" | "video", model: string | null): string | null {
  if (!model) return null;
  const list =
    kind === "text" ? TEXT_MODELS : kind === "image" ? IMAGE_MODELS : VIDEO_MODELS;
  return list.some((m) => m.id === model) ? model : null;
}

const GATEWAY_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";

function textKey() {
  return process.env["TEXT_AI_API_KEY"] || process.env["LOVABLE_API_KEY"] || "";
}
function imageKey() {
  return process.env["IMAGE_AI_API_KEY"] || process.env["LOVABLE_API_KEY"] || "";
}
function videoKey() {
  return process.env["VIDEO_AI_API_KEY"] || process.env["LOVABLE_API_KEY"] || "";
}
/** Any REST video vendor can be wired by overriding this base URL. */
function videoBaseUrl() {
  return (process.env["VIDEO_API_BASE_URL"] || "https://ai.gateway.lovable.dev/v1/videos").replace(
    /\/$/,
    "",
  );
}

export type CredentialKind =
  | "text"
  | "image"
  | "video"
  | "sandbox"
  | "openai"
  | "gemini"
  | "stripe"
  | "stripe_webhook"
  | "stripe_publishable"
  | "payment_button_id"
  | "livekit_url"
  | "livekit_key"
  | "livekit_secret"
  | "github_client_id"
  | "github_client_secret"
  | "supabase_client_id"
  | "supabase_client_secret"
  | "grok"
  | "anthropic"
  | "lovable"
  | "resend"
  | "storage_endpoint"
  | "storage_bucket"
  | "storage_access_key"
  | "storage_secret_key"
  | "cloud_mgmt_token"
  | "cloud_org_slug"
  | "elevenlabs"
  | "daytona"
  | "fly_token"
  | "fly_app"
  | "namecheap_api_user"
  | "namecheap_api_key"
  | "namecheap_client_ip";

interface StoredCredential {
  api_key: string;
  base_url: string | null;
  last_four: string | null;
  updated_at: string;
}

/**
 * Admin-managed keys live in `provider_credentials` (service-role only) and
 * take precedence over env vars. Values never leave the server.
 */
async function storedCredential(kind: CredentialKind): Promise<StoredCredential | null> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("provider_credentials")
      .select("api_key, base_url, last_four, updated_at")
      .eq("kind", kind)
      .maybeSingle();
    return (data as StoredCredential | null) ?? null;
  } catch {
    return null;
  }
}

async function resolveKey(kind: "text" | "image" | "video", envKey: string) {
  const stored = await storedCredential(kind);
  return stored?.api_key || envKey;
}

export class ProviderError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

function mapUpstreamError(status: number, fallback: string): ProviderError {
  if (status === 429) return new ProviderError("Rate limit reached. Try again shortly.", 429);
  if (status === 402)
    return new ProviderError("AI credits exhausted. Add credits to continue.", 402);
  if (status === 401 || status === 403)
    return new ProviderError("The provider rejected the configured credentials.", 502);
  // Never surface raw provider bodies (may contain credentials/ids).
  return new ProviderError(fallback, 502);
}

export const gatewayTextProvider: TextProvider = {
  id: "lovable-ai-gateway",
  isConfigured: () => Boolean(textKey()),
  async generateText({ messages, model, stream, signal }) {
    signal?.throwIfAborted();
    if (model?.startsWith("anthropic/")) {
      // Claude via Anthropic's OpenAI-compatible endpoint, using the admin's Anthropic key.
      const akey = await resolveStoredKey("anthropic");
      if (!akey) throw new ProviderError("Add an Anthropic key in Admin to use Claude.", 503);
      const res = await fetch("https://api.anthropic.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${akey}`, "x-api-key": akey, "Content-Type": "application/json" },
        body: JSON.stringify({ model: model.slice(10), messages, stream: Boolean(stream), max_tokens: 8192 }),
        signal: signal ?? null,
      });
      if (!res.ok) {
        console.error("[ai] anthropic text error", res.status);
        throw mapUpstreamError(res.status, "Claude could not complete this request.");
      }
      return res;
    }
    const key = await resolveKey("text", textKey());
    if (!key) throw new ProviderError("Text generation is not configured yet.", 503);

    const res = await fetch(GATEWAY_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: model || DEFAULT_TEXT_MODEL,
        messages,
        stream: Boolean(stream),
      }),
      signal: signal ?? null,
    });

    if (!res.ok) {
      console.error("[ai] gateway text error", res.status, (await res.clone().text()).slice(0, 500));
    }
    if (!res.ok) throw mapUpstreamError(res.status, "The AI provider could not complete this request.");
    return res;
  },
};

/** OpenAI-compatible chat call with an owner-stored key (Gemini or OpenAI). */
async function ownKeyText(url: string, key: string, model: string, messages: ChatMessage[], signal?: AbortSignal, onText?: (text: string) => void) {
  signal?.throwIfAborted();
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages, ...(onText ? { stream: true } : {}) }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(90_000)]) : AbortSignal.timeout(90_000),
  });
  if (!res.ok) {
    console.error("[ai] own-key text error", model, res.status);
    throw mapUpstreamError(res.status, "The AI provider could not complete this request.");
  }
  if (onText && res.body) return streamedText(res, onText, signal);
  const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const content = json.choices?.[0]?.message?.content ?? "";
  if (!content) throw new ProviderError("The AI provider returned an empty answer.", 502);
  return content;
}

/** Read a streamed reply, reporting text as it arrives; a reply that ended early but has text is kept. */
async function streamedText(res: Response, onText: (text: string) => void, signal?: AbortSignal) {
  const { readChatStream } = await import("../chat-stream");
  let got = "";
  try {
    const out = await readChatStream(res.body!, (t) => { got = t; onText(t); }, signal);
    got = out.text;
  } catch (error) {
    signal?.throwIfAborted();
    if (!got.trim()) throw error;
  }
  if (!got.trim()) throw new ProviderError("The AI provider returned an empty answer.", 502);
  return got;
}

/**
 * Non-streaming text with failover: the admin's own OpenAI / Gemini / Grok keys
 * first (unless Claude was chosen), then gateway models, then custom platforms.
 */
export async function generateTextOnce(messages: ChatMessage[], model?: string, signal?: AbortSignal, onText?: (text: string) => void): Promise<string> {
  signal?.throwIfAborted();
  const models = [
    model || DEFAULT_TEXT_MODEL,
    ...TEXT_MODELS.map((m) => m.id).filter((id) => !id.startsWith("anthropic/")),
  ].filter(
    (m, i, all) => all.indexOf(m) === i,
  );
  let lastError: unknown;

  // Your own saved keys (pictures→OpenAI, then Gemini, OpenAI, Grok) go first for fast, reliable builds.
  if (!model?.startsWith("anthropic/")) {
  const hasPictures = messages.some((m) => Array.isArray(m.content) && m.content.some((c) => c.type === "image_url"));
  if (hasPictures) {
    const openaiFirst = await resolveStoredKey("openai");
    if (openaiFirst) {
      try {
        return await ownKeyText("https://api.openai.com/v1/chat/completions", openaiFirst, "gpt-4o", messages, signal, onText);
      } catch (error) {
        lastError = error;
      }
    }
  }
  const { readSettingsBlob } = await import("@/lib/pricing.server");
  const { primaryBuilderFrom } = await import("@/lib/builder-controls");
  const primary = primaryBuilderFrom(await readSettingsBlob().catch(() => ({})));
  const own = {
    grok: ["https://api.x.ai/v1/chat/completions", "grok-4.20-0309-non-reasoning"],
    openai: ["https://api.openai.com/v1/chat/completions", "gpt-4o-mini"],
    gemini: ["https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", "gemini-3.8-flash"],
  } as const;
  // Chosen builder first; "platform" skips own keys here and uses them after the gateway.
  const order = primary === "platform" ? [] : [primary, ...(["grok", "openai", "gemini"] as const).filter((k) => k !== primary)];
  for (const kind of order) {
    const key = await resolveStoredKey(kind);
    if (!key) continue;
    try {
      return await ownKeyText(own[kind][0], key, own[kind][1], messages, signal, onText);
    } catch (error) {
      lastError = error;
    }
  }
  }
  gateway: for (const candidate of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        signal?.throwIfAborted();
        const res = await gatewayTextProvider.generateText({ messages, model: candidate, stream: Boolean(onText), signal });
        if (onText && res.body) return await streamedText(res, onText, signal);
        const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const content = json.choices?.[0]?.message?.content ?? "";
        if (content) return content;
        lastError = new ProviderError("The AI provider returned an empty answer.", 502);
        break;
      } catch (error) {
        signal?.throwIfAborted();
        lastError = error;
        if (!canFailOver(error)) throw error;
        const status = error instanceof ProviderError ? error.status : 502;
        // Out of credits applies to every gateway model, so go straight to the owner keys.
        if (status === 402) break gateway;
        // Retry the same model once only for transient overload; otherwise move on.
        if (attempt === 0 && (status === 429 || status >= 500)) {
          await new Promise((r) => setTimeout(r, 1200 + Math.random() * 500));
          continue;
        }
        break;
      }
    }
  }

  // Platform AI chosen first: own keys are the backup after the gateway.
  if (!model?.startsWith("anthropic/")) {
    const { readSettingsBlob } = await import("@/lib/pricing.server");
    const { primaryBuilderFrom } = await import("@/lib/builder-controls");
    if (primaryBuilderFrom(await readSettingsBlob().catch(() => ({}))) === "platform") {
      const own = [["grok", "https://api.x.ai/v1/chat/completions", "grok-4.20-0309-non-reasoning"], ["openai", "https://api.openai.com/v1/chat/completions", "gpt-4o-mini"], ["gemini", "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", "gemini-3.8-flash"]] as const;
      for (const [kind, url, m] of own) {
        const key = await resolveStoredKey(kind);
        if (!key) continue;
        try { return await ownKeyText(url, key, m, messages, signal, onText); } catch (error) { signal?.throwIfAborted(); lastError = error; }
      }
    }
  }
  // Admin-added custom providers / gateways (OpenAI-compatible), tried last.
  for (const c of await listCustomProviders()) {
    try {
      return await ownKeyText(c.endpoint, c.apiKey, c.model, messages, signal, onText);
    } catch (error) {
      lastError = error;
    }
  }
  signal?.throwIfAborted();
  throw lastError instanceof Error
    ? lastError
    : new ProviderError("The AI provider could not complete this request.", 502);
}

/**
 * Custom providers are rows with kind "custom:<slug>"; base_url holds the
 * OpenAI-compatible chat endpoint plus "#model=<id>" so no schema change is needed.
 */
export async function listCustomProviders(): Promise<Array<{ slug: string; endpoint: string; model: string; apiKey: string; updatedAt: string | null }>> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("provider_credentials")
      .select("kind, api_key, base_url, updated_at")
      .like("kind", "custom:%")
      .order("updated_at", { ascending: true });
    return (data ?? []).flatMap((r) => {
      const [endpoint = "", frag = ""] = (r.base_url ?? "").split("#model=");
      if (!endpoint || !frag) return [];
      return [{ slug: r.kind.slice(7), endpoint: normalizeChatEndpoint(endpoint), model: decodeURIComponent(frag), apiKey: r.api_key, updatedAt: r.updated_at }];
    });
  } catch {
    return [];
  }
}

/** Accept a bare base URL (".../v1") as well as the full chat-completions URL. */
export function normalizeChatEndpoint(url: string) {
  const u = url.trim().replace(/\/+$/, "");
  return /\/chat\/completions$/.test(u) ? u : `${u}/chat/completions`;
}

const IMAGES_URL = "https://ai.gateway.lovable.dev/v1/images/generations";

/** OpenAI image models accept a fixed set of sizes; map the UI presets onto them. */
function openAiSize(size?: string) {
  if (!size) return undefined;
  const [w = "0", h = "0"] = size.split("x");
  const width = Number(w);
  const height = Number(h);
  if (!width || !height) return undefined;
  if (width > height) return "1536x1024";
  if (height > width) return "1024x1536";
  return "1024x1024";
}

/** True when another key could still succeed where this one failed. */
function canFailOver(error: unknown) {
  const status = error instanceof ProviderError ? error.status : 502;
  const message = error instanceof Error ? error.message : "";
  return (
    [401, 402, 403, 404, 429].includes(status) ||
    status >= 500 ||
    /quota|billing|credit|exceeded|rate limit|no image/i.test(message)
  );
}

// When a provider key reports it is out of quota, skip it for a while so each
// request goes straight to the next key instead of waiting on a known failure.
const QUOTA_COOLDOWN_MS = 30 * 60 * 1000;
const quotaCooldown = new Map<string, number>();
export function isProviderCoolingDown(label: string) {
  const until = quotaCooldown.get(label);
  if (!until) return false;
  if (Date.now() > until) { quotaCooldown.delete(label); return false; }
  return true;
}
export function noteProviderFailure(label: string, status: number, message: string) {
  if (status === 429 || status === 402 || /quota|billing|credit|exceeded|exhausted/i.test(message))
    quotaCooldown.set(label, Date.now() + QUOTA_COOLDOWN_MS);
}

/** Image generation with the owner's own Gemini key, billed to their Google account. */
async function ownGeminiImage(key: string, prompt: string) {
  for (const model of ["gemini-3.1-flash-image", "gemini-2.5-flash-image"]) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { responseModalities: ["IMAGE", "TEXT"] },
        }),
      },
    );
    const json = (await res.json().catch(() => null)) as {
      candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> } }>;
      error?: { message?: string };
    } | null;
    if (!res.ok) {
      if (res.status === 404) continue;
      throw mapUpstreamError(res.status, json?.error?.message || "Image generation failed.");
    }
    const img = json?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
    if (img?.data) return { url: `data:${img.mimeType || "image/png"};base64,${img.data}` };
  }
  throw new ProviderError("The image provider returned no image.", 502);
}

/** Image generation with the owner's own OpenAI key. */
async function ownOpenAiImage(key: string, prompt: string, size?: string) {
  const res = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "gpt-image-2.5-sunburst",
      prompt,
      ...(openAiSize(size) ? { size: openAiSize(size) } : {}),
    }),
  });
  const json = (await res.json().catch(() => null)) as {
    data?: Array<{ b64_json?: string; url?: string }>;
    error?: { message?: string };
  } | null;
  if (!res.ok) throw mapUpstreamError(res.status, json?.error?.message || "Image generation failed.");
  const first = json?.data?.[0];
  const url = first?.url || (first?.b64_json ? `data:image/png;base64,${first.b64_json}` : undefined);
  if (!url) throw new ProviderError("The image provider returned no image.", 502);
  return { url };
}

export const gatewayImageProvider: ImageProvider = {
  id: "lovable-ai-gateway",
  isConfigured: () => Boolean(imageKey()),
  async generateImage({ prompt, model, size, negativePrompt, provider }) {
    const selected = model || DEFAULT_IMAGE_MODEL;
    const fullPrompt = [prompt, negativePrompt ? `Avoid: ${negativePrompt}.` : "", size ? `Compose for an exact ${size} pixel frame.` : ""]
      .filter(Boolean)
      .join(" ");

    const runGateway = async (key: string) => {
      // OpenAI image models use the images endpoint; Gemini image models use the
      // chat endpoint with image modalities.
      if (selected.startsWith("openai/")) {
        const requestedSize = openAiSize(size);
        const res = await fetch(IMAGES_URL, {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: selected,
            prompt: fullPrompt,
            ...(requestedSize ? { size: requestedSize } : {}),
          }),
        });

        if (!res.ok)
          throw mapUpstreamError(res.status, "The image provider could not complete this request.");

        const json = (await res.json()) as {
          data?: Array<{ b64_json?: string; url?: string }>;
          output_format?: string;
        };
        const first = json.data?.[0];
        const url = first?.url
          ? first.url
          : first?.b64_json
            ? `data:image/${json.output_format || "png"};base64,${first.b64_json}`
            : undefined;
        if (!url) throw new ProviderError("The image provider returned no image.", 502);
        return { url };
      }

      const res = await fetch(GATEWAY_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: selected,
          messages: [
            {
              role: "user",
              content: [fullPrompt, size ? `Target aspect/size: ${size}.` : ""]
                .filter(Boolean)
                .join(" "),
            },
          ],
          modalities: ["image", "text"],
        }),
      });

      if (!res.ok)
        throw mapUpstreamError(res.status, "The image provider could not complete this request.");

      const json = (await res.json()) as {
        choices?: Array<{ message?: { images?: Array<{ image_url?: { url?: string } }> } }>;
      };
      const url = json.choices?.[0]?.message?.images?.[0]?.image_url?.url;
      if (!url) throw new ProviderError("The image provider returned no image.", 502);
      return { url };
    };

    // Try each configured key in turn, so one out of quota or credit does not
    // stop the request while another still works.
    const [ownGemini, ownOpenAi, gatewayKey] = await Promise.all([
      resolveStoredKey("gemini"),
      resolveStoredKey("openai"),
      resolveKey("image", imageKey()),
    ]);

    const attempts: Array<{ label: string; run: () => Promise<{ url: string }> }> = [];
    if (ownGemini && !isProviderCoolingDown("gemini")) attempts.push({ label: "gemini", run: () => ownGeminiImage(ownGemini, fullPrompt) });
    if (ownOpenAi)
      attempts.push({ label: "openai", run: () => ownOpenAiImage(ownOpenAi, fullPrompt, size) });
    if (gatewayKey) attempts.push({ label: "gateway", run: () => runGateway(gatewayKey) });

    // Chosen provider goes first; fallbacks follow (OpenAI, then the gateway).
    const order: Record<string, string[]> = {
      openai: ["openai", "gateway"],
      gemini: ["gemini", "openai", "gateway"],
      gateway: ["gateway", "openai"],
    };
    if (provider && provider !== "auto" && order[provider]) {
      const wanted = order[provider]!;
      const picked = wanted
        .map((label) => attempts.find((a) => a.label === label))
        .filter((a): a is (typeof attempts)[number] => Boolean(a));
      attempts.splice(0, attempts.length, ...picked);
    }

    if (attempts.length === 0)
      throw new ProviderError("Image generation is not configured yet.", 503);

    let lastError: unknown = new ProviderError("Image generation failed.", 502);
    for (const attempt of attempts) {
      try {
        return await attempt.run();
      } catch (error) {
        lastError = error;
        if (!canFailOver(error)) throw error;
        noteProviderFailure(attempt.label, (error as { status?: number })?.status ?? 0, error instanceof Error ? error.message : "");
        console.error("[ai] image provider failed over", attempt.label);
      }
    }
    throw lastError;
  },

};

const XAI_VIDEO_URL = "https://api.x.ai/v1/videos";

/** Normalizes the many shapes vendors use for async job payloads. */
function readJob(json: Record<string, unknown>): { id: string; status: string; url?: string } {
  const id = String(json["id"] ?? json["job_id"] ?? json["name"] ?? "");
  const rawStatus = String(json["status"] ?? json["state"] ?? "processing").toLowerCase();
  const status = ["succeeded", "success", "completed", "done"].includes(rawStatus)
    ? "completed"
    : ["failed", "error", "canceled", "cancelled"].includes(rawStatus)
      ? "failed"
      : "processing";
  const output = json["output"] as Record<string, unknown> | undefined;
  const url =
    (json["video_url"] as string | undefined) ??
    (json["output_url"] as string | undefined) ??
    (json["url"] as string | undefined) ??
    (output?.["url"] as string | undefined) ??
    (Array.isArray(json["data"])
      ? ((json["data"] as Array<Record<string, unknown>>)[0]?.["url"] as string | undefined)
      : undefined);
  return { id, status, ...(url ? { url } : {}) };
}

/**
 * Async video adapter. Talks to any REST vendor that exposes
 * POST <base> (create job) and GET <base>/<id> (poll job).
 */
export const videoProvider: VideoProvider = {
  id: "lovable-ai-gateway-video",
  isConfigured: () => Boolean(videoKey()),
  async createVideo({ prompt, model, durationSeconds, aspectRatio, sourceUrl, sourceKind }) {
    if (model?.startsWith("xai/")) {
      const xkey = await resolveStoredKey("grok");
      if (!xkey) throw new ProviderError("Add an xAI key in Admin to use xAI video.", 503);
      const res = await fetch(`${XAI_VIDEO_URL}/generations`, {
        method: "POST",
        headers: { Authorization: `Bearer ${xkey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: model.slice(4),
          prompt,
          ...(durationSeconds ? { duration: Math.min(15, durationSeconds) } : {}),
          ...(aspectRatio ? { aspect_ratio: aspectRatio } : {}),
          ...(sourceUrl && sourceKind !== "video" ? { image: { url: sourceUrl } } : {}),
        }),
      });
      if (!res.ok) throw new ProviderError('xAI could not start this video.', res.status);
      const json = (await res.json()) as Record<string, unknown>;
      const rid = String(json["request_id"] ?? json["id"] ?? "");
      if (!rid) throw new ProviderError("xAI returned no job id.", 502);
      return { id: `xai:${rid}`, status: "processing" };
    }
    const stored = await storedCredential("video");
    const key = stored?.api_key || videoKey();
    const base = (stored?.base_url || videoBaseUrl()).replace(/\/$/, "");
    if (!key) throw new ProviderError("Video generation is not configured yet.", 503);

    const res = await fetch(base, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: model || DEFAULT_VIDEO_MODEL,
        prompt,
        duration: Math.min(10, Math.max(3, Math.round(durationSeconds || 5))),
        resolution: "720p",
        aspect_ratio: aspectRatio === "9:16" ? "9:16" : aspectRatio === "1:1" ? "1:1" : "16:9",
        ...(sourceUrl
          ? sourceKind === "video"
            ? { video_url: sourceUrl }
            : { image_url: sourceUrl }
          : {}),
      }),
    });

    if (!res.ok)
      throw new ProviderError('The video provider could not start this job.', res.status);

    const job = readJob((await res.json()) as Record<string, unknown>);
    if (!job.id) throw new ProviderError("The video provider returned no job id.", 502);
    return job;
  },
  async getVideoStatus(id) {
    if (id.startsWith("xai:")) {
      const xkey = await resolveStoredKey("grok");
      if (!xkey) throw new ProviderError("Add an xAI key in Admin to use xAI video.", 503);
      const res = await fetch(`${XAI_VIDEO_URL}/${encodeURIComponent(id.slice(4))}`, {
        headers: { Authorization: `Bearer ${xkey}` },
      });
      if (!res.ok) throw new ProviderError('Could not read the xAI video status.', res.status);
      const json = (await res.json()) as Record<string, unknown>;
      const video = json["video"] as Record<string, unknown> | undefined;
      const job = readJob({ ...json, ...(video?.["url"] ? { url: video["url"] } : {}) });
      return { ...job, id, ...(job.url && job.status === "processing" ? { status: "completed" } : {}) };
    }
    const stored = await storedCredential("video");
    const key = stored?.api_key || videoKey();
    const base = (stored?.base_url || videoBaseUrl()).replace(/\/$/, "");
    if (!key) throw new ProviderError("Video generation is not configured yet.", 503);

    const res = await fetch(`${base}/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${key}` },
    });
    if (!res.ok) throw new ProviderError('Could not read the video job status.', res.status);
    const job = readJob((await res.json()) as Record<string, unknown>);
    const jobId = job.id || id;
    // The gateway serves the finished MP4 from /content; point at our proxy so the link never expires early.
    if (job.status === "completed" && !job.url && /^video_[a-z0-9]+$/i.test(jobId))
      return { ...job, id: jobId, url: `/api/public/video/${jobId}` };
    return { ...job, id: jobId };
  },
};

/** Configured / not-configured plus where the key comes from. Never returns key material. */
/** Extra credential slots that are stored but not part of providerStatus(). */
const EXTRA_KINDS = {
  sandbox: { provider: "e2b", envVar: "E2B_API_KEY" },
  openai: { provider: "openai", envVar: "OPENAI_API_KEY" },
  gemini: { provider: "google-gemini", envVar: "GEMINI_API_KEY" },
  stripe: { provider: "stripe", envVar: "STRIPE_SECRET_KEY" },
  stripe_webhook: { provider: "stripe", envVar: "STRIPE_WEBHOOK_SECRET" },
  stripe_publishable: { provider: "stripe", envVar: "STRIPE_PUBLISHABLE_KEY" },
  payment_button_id: { provider: "payment", envVar: "PAYMENT_BUTTON_ID" },
  livekit_url: { provider: "livekit", envVar: "LIVEKIT_URL" },
  livekit_key: { provider: "livekit", envVar: "LIVEKIT_API_KEY" },
  livekit_secret: { provider: "livekit", envVar: "LIVEKIT_API_SECRET" },
  github_client_id: { provider: "github", envVar: "GITHUB_CLIENT_ID" },
  github_client_secret: { provider: "github", envVar: "GITHUB_CLIENT_SECRET" },
  supabase_client_id: { provider: "supabase", envVar: "SUPABASE_OAUTH_CLIENT_ID" },
  supabase_client_secret: { provider: "supabase", envVar: "SUPABASE_OAUTH_CLIENT_SECRET" },
  grok: { provider: "xai", envVar: "XAI_API_KEY" },
  anthropic: { provider: "anthropic", envVar: "ANTHROPIC_API_KEY" },
  lovable: { provider: "lovable", envVar: "LOVABLE_API_KEY" },
  resend: { provider: "resend", envVar: "RESEND_API_KEY" },
  elevenlabs: { provider: "elevenlabs", envVar: "ELEVENLABS_API_KEY" },
  daytona: { provider: "daytona", envVar: "DAYTONA_API_KEY" },
  fly_token: { provider: "fly", envVar: "FLY_API_TOKEN" },
  fly_app: { provider: "fly", envVar: "FLY_APP_NAME" },
  storage_endpoint: { provider: "s3-storage", envVar: "STORAGE_ENDPOINT" },
  storage_bucket: { provider: "s3-storage", envVar: "STORAGE_BUCKET" },
  storage_access_key: { provider: "s3-storage", envVar: "STORAGE_ACCESS_KEY_ID" },
  storage_secret_key: { provider: "s3-storage", envVar: "STORAGE_SECRET_ACCESS_KEY" },
  cloud_mgmt_token: { provider: "supabase", envVar: "PELLUX_CLOUD_MGMT_TOKEN" },
  cloud_org_slug: { provider: "supabase", envVar: "PELLUX_CLOUD_ORG_SLUG" },
  namecheap_api_user: { provider: "namecheap", envVar: "NAMECHEAP_API_USER" },
  namecheap_api_key: { provider: "namecheap", envVar: "NAMECHEAP_API_KEY" },
  namecheap_client_ip: { provider: "namecheap", envVar: "NAMECHEAP_CLIENT_IP" },
} as const;

export type StoredCredentialKind = "text" | "image" | "video" | keyof typeof EXTRA_KINDS;

/** Admin-stored key first, environment variable second. */
export async function resolveStoredKey(kind: StoredCredentialKind, envKey?: string) {
  const stored = await storedCredential(kind as CredentialKind);
  if (stored?.api_key) return stored.api_key;
  if (envKey) return envKey;
  const envVar = (EXTRA_KINDS as Record<string, { envVar: string }>)[kind]?.envVar;
  return envVar ? (process.env[envVar] ?? "") : "";
}

export async function providerStatusDetailed() {
  const base = providerStatus();
  const kinds = [
    "text",
    "image",
    "video",
    "sandbox",
    "openai",
    "gemini",
    "stripe",
    "stripe_webhook",
    "stripe_publishable",
    "payment_button_id",
    "livekit_url",
    "livekit_key",
    "livekit_secret",
    "github_client_id",
    "github_client_secret",
    "supabase_client_id",
    "supabase_client_secret",
    "grok",
    "anthropic",
    "lovable",
    "resend",
    "elevenlabs",
    "daytona",
    "fly_token",
    "fly_app",
    "storage_endpoint",
    "storage_bucket",
    "storage_access_key",
    "storage_secret_key",
    "cloud_mgmt_token",
    "cloud_org_slug",
    "namecheap_api_user",
    "namecheap_api_key",
    "namecheap_client_ip",
  ] as const;
  const stored = await Promise.all(kinds.map((k) => storedCredential(k as CredentialKind)));
  return kinds.map((kind, i) => {
    const row = stored[i];
    const extra = (EXTRA_KINDS as Record<string, { provider: string; envVar: string }>)[kind];
    const envConfigured = extra
      ? Boolean(process.env[extra.envVar])
      : base[kind as "text"].configured;
    return {
      kind,
      provider: extra ? extra.provider : base[kind as "text"].provider,
      defaultModel: extra ? null : base[kind as "text"].defaultModel,
      configured: Boolean(row?.api_key) || envConfigured,
      source: row?.api_key ? ("admin" as const) : envConfigured ? ("env" as const) : ("none" as const),
      lastFour: row?.last_four ?? null,
      // Display-only: first 4 + last 4 characters, never the full key.
      preview: row?.api_key
        ? row.api_key.length > 12
          ? `${row.api_key.slice(0, 4)}••••${row.api_key.slice(-4)}`
          : "••••••••"
        : null,
      baseUrl: row?.base_url ?? null,
      updatedAt: row?.updated_at ?? null,
    };
  });
}

export function providerStatus() {
  return {
    text: {
      provider: gatewayTextProvider.id,
      configured: gatewayTextProvider.isConfigured(),
      defaultModel: DEFAULT_TEXT_MODEL,
    },
    image: {
      provider: gatewayImageProvider.id,
      configured: gatewayImageProvider.isConfigured(),
      defaultModel: DEFAULT_IMAGE_MODEL,
    },
    video: {
      provider: videoProvider.id,
      configured: videoProvider.isConfigured(),
      defaultModel: DEFAULT_VIDEO_MODEL,
    },
  };
}

export type ProviderKind = "text" | "image" | "video";

export interface ProviderSetting {
  kind: ProviderKind;
  enabled: boolean;
  default_model: string | null;
}

/** Admin-managed enable/default-model settings, merged with env configuration. */
export async function readProviderSettings(): Promise<Record<ProviderKind, ProviderSetting>> {
  const fallback: Record<ProviderKind, ProviderSetting> = {
    text: { kind: "text", enabled: true, default_model: DEFAULT_TEXT_MODEL },
    image: { kind: "image", enabled: true, default_model: DEFAULT_IMAGE_MODEL },
    video: { kind: "video", enabled: true, default_model: DEFAULT_VIDEO_MODEL },
  };
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("provider_settings")
      .select("kind, enabled, default_model");
    for (const row of data ?? []) {
      const kind = row.kind as ProviderKind;
      if (fallback[kind])
        fallback[kind] = {
          kind,
          enabled: row.enabled,
          default_model: knownModel(kind, row.default_model) ?? fallback[kind].default_model,
        };
    }
  } catch {
    /* settings are an override layer; env config still applies */
  }
  return fallback;
}

/** Throws when an admin disabled the capability, otherwise returns the model to use. */
export async function resolveProvider(kind: ProviderKind, requestedModel?: string | undefined) {
  const settings = (await readProviderSettings())[kind];
  if (!settings.enabled) {
    throw new ProviderError(`${kind} generation is currently disabled by an administrator.`, 503);
  }
  return { model: requestedModel || settings.default_model || undefined };
}

/** One tiny request with a single saved key, so Admin can see whether that key answers. */
export async function liveTestOwnKey(kind: "grok" | "openai" | "gemini" | "anthropic") {
  const key = await resolveStoredKey(kind);
  if (!key) return { ok: false, ms: 0, status: 0 };
  const started = Date.now();
  const ping = [{ role: "user", content: "Reply with the single word: ok" }];
  const targets = {
    grok: ["https://api.x.ai/v1/chat/completions", "grok-4.20-0309-non-reasoning"],
    openai: ["https://api.openai.com/v1/chat/completions", "gpt-4o-mini"],
    gemini: ["https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", "gemini-3.8-flash"],
  } as const;
  try {
    const res = kind === "anthropic"
      ? await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
          body: JSON.stringify({ model: "claude-haiku-4-5", max_tokens: 8, messages: ping }),
          signal: AbortSignal.timeout(30_000),
        })
      : await fetch(targets[kind][0], {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({ model: targets[kind][1], messages: ping, max_tokens: 8 }),
          signal: AbortSignal.timeout(30_000),
        });
    await res.body?.cancel().catch(() => {});
    return { ok: res.ok, ms: Date.now() - started, status: res.status };
  } catch {
    return { ok: false, ms: Date.now() - started, status: 0 };
  }
}
