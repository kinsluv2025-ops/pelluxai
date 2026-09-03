// SECURITY: this module is server-only (*.server.ts is blocked from client
// bundles). Provider secrets are read from process.env at call time and never
// returned to the browser.
import type { ImageProvider, TextProvider, VideoProvider, ChatMessage } from "./types";
import { DEFAULT_IMAGE_MODEL, DEFAULT_TEXT_MODEL } from "./types";

const GATEWAY_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";

function textKey() {
  return process.env["TEXT_AI_API_KEY"] || process.env["LOVABLE_API_KEY"] || "";
}
function imageKey() {
  return process.env["IMAGE_AI_API_KEY"] || process.env["LOVABLE_API_KEY"] || "";
}
function videoKey() {
  return process.env["VIDEO_AI_API_KEY"] || "";
}

export class ProviderError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

export const gatewayTextProvider: TextProvider = {
  id: "lovable-ai-gateway",
  isConfigured: () => Boolean(textKey()),
  async generateText({ messages, model, stream }) {
    const key = textKey();
    if (!key) throw new ProviderError("Text generation is not configured yet.", 503);

    const res = await fetch(GATEWAY_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: model || DEFAULT_TEXT_MODEL,
        messages,
        stream: Boolean(stream),
      }),
    });

    if (!res.ok) {
      if (res.status === 429) throw new ProviderError("Rate limit reached. Try again shortly.", 429);
      if (res.status === 402)
        throw new ProviderError("AI credits exhausted. Add credits to continue.", 402);
      // Never surface raw provider bodies (may contain credentials/ids).
      throw new ProviderError("The AI provider could not complete this request.", 502);
    }
    return res;
  },
};

export async function generateTextOnce(messages: ChatMessage[], model?: string): Promise<string> {
  const res = await gatewayTextProvider.generateText({ messages, model, stream: false });
  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return json.choices?.[0]?.message?.content ?? "";
}

export const gatewayImageProvider: ImageProvider = {
  id: "lovable-ai-gateway",
  isConfigured: () => Boolean(imageKey()),
  async generateImage({ prompt, model, size, negativePrompt }) {
    const key = imageKey();
    if (!key) throw new ProviderError("Image generation is not configured yet.", 503);

    const fullPrompt = [
      prompt,
      size ? `Target aspect/size: ${size}.` : "",
      negativePrompt ? `Avoid: ${negativePrompt}.` : "",
    ]
      .filter(Boolean)
      .join(" ");

    const res = await fetch(GATEWAY_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: model || DEFAULT_IMAGE_MODEL,
        messages: [{ role: "user", content: fullPrompt }],
        modalities: ["image", "text"],
      }),
    });

    if (!res.ok) {
      if (res.status === 429) throw new ProviderError("Rate limit reached. Try again shortly.", 429);
      if (res.status === 402)
        throw new ProviderError("AI credits exhausted. Add credits to continue.", 402);
      throw new ProviderError("The image provider could not complete this request.", 502);
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { images?: Array<{ image_url?: { url?: string } }> } }>;
    };
    const url = json.choices?.[0]?.message?.images?.[0]?.image_url?.url;
    if (!url) throw new ProviderError("The image provider returned no image.", 502);
    return { url };
  },
};

// No default video vendor is wired up. The adapter reports an honest
// "not configured" state instead of faking a successful generation.
export const videoProvider: VideoProvider = {
  id: "unconfigured",
  isConfigured: () => Boolean(videoKey()),
  async createVideo() {
    throw new ProviderError("Video generation is not configured yet.", 503);
  },
  async getVideoStatus() {
    throw new ProviderError("Video generation is not configured yet.", 503);
  },
};

export function providerStatus() {
  return {
    text: { provider: gatewayTextProvider.id, configured: gatewayTextProvider.isConfigured() },
    image: { provider: gatewayImageProvider.id, configured: gatewayImageProvider.isConfigured() },
    video: { provider: videoProvider.id, configured: videoProvider.isConfigured() },
  };
}
