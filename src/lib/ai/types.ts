// Provider-independent AI contracts. The UI and server functions depend on
// these interfaces only, so a provider can be swapped without a rewrite.

export type ChatRole = "system" | "user" | "assistant";

export type ChatContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export interface ChatMessage {
  role: ChatRole;
  content: string | ChatContentPart[];
}

export interface TextProvider {
  readonly id: string;
  isConfigured(): boolean;
  generateText(request: {
    messages: ChatMessage[];
    model?: string | undefined;
    stream?: boolean | undefined;
    signal?: AbortSignal | undefined;
  }): Promise<Response>;
}

export interface ImageProvider {
  readonly id: string;
  isConfigured(): boolean;
  generateImage(request: {
    prompt: string;
    model?: string | undefined;
    size?: string | undefined;
    negativePrompt?: string | undefined;
    provider?: "auto" | "openai" | "gemini" | "gateway" | undefined;
  }): Promise<{ url: string }>;
}

export interface VideoProvider {
  readonly id: string;
  isConfigured(): boolean;
  createVideo(request: {
    prompt: string;
    model?: string | undefined;
    durationSeconds?: number | undefined;
    aspectRatio?: string | undefined;
    sourceUrl?: string | undefined;
    sourceKind?: "image" | "video" | undefined;
  }): Promise<{ id: string; status: string }>;
  getVideoStatus(id: string): Promise<{ id: string; status: string; url?: string | undefined }>;
}

export const TEXT_MODELS = [
  { id: "google/gemini-3.8-flash", label: "Pellux Chat Fast (default)" },
  { id: "google/gemini-4-argon", label: "Pellux Ultra (leading model)" },
  { id: "openai/gpt-5.5", label: "Pellux Genius (leading reasoning)" },
  { id: "google/gemini-3.1-pro-preview", label: "Pellux Chat Pro (deep reasoning)" },
  { id: "google/gemini-3.1-flash-lite", label: "Pellux Chat Lite (cheapest)" },
  { id: "anthropic/claude-sonnet-4-5", label: "Pellux Claude Sonnet" },
  { id: "anthropic/claude-opus-4-1", label: "Pellux Claude Opus" },
] as const;

export const IMAGE_MODELS = [
  { id: "openai/gpt-image-2.5-sunburst", label: "Pellux Image Pro (best quality)" },
  { id: "openai/gpt-image-2.5-flare", label: "Pellux Image Fast (fastest)" },
  { id: "google/gemini-3.1-flash-image", label: "Pellux Image Edit" },
] as const;

export const VIDEO_MODELS = [
  { id: "google/gemini-omni-1.1-flash", label: "Pellux Video Fast (default)" },
  { id: "google/veo-3.1-fast", label: "Pellux Video Balanced" },
  { id: "google/veo-3.1-lite", label: "Pellux Video Lite (cheapest)" },
  { id: "google/veo-3.1", label: "Pellux Video Pro (highest quality)" },
  { id: "xai/grok-imagine-video-1.5", label: "Pellux Video xAI (Grok Imagine 1.5)" },
  { id: "xai/grok-imagine-video-1.5-lite", label: "Pellux Video xAI Lite" },
  { id: "xai/grok-imagine-video", label: "Pellux Video xAI Classic" },
] as const;

export const DEFAULT_TEXT_MODEL = TEXT_MODELS[0].id;
export const DEFAULT_IMAGE_MODEL = IMAGE_MODELS[0].id;
export const DEFAULT_VIDEO_MODEL = VIDEO_MODELS[0].id;
