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
  { id: "google/gemini-3.8-flash", label: "Gemini 3.8 Flash (fast, default)" },
  { id: "google/gemini-3.1-flash-lite", label: "Gemini 3.1 Flash Lite (cheapest)" },
  { id: "google/gemini-3.1-pro-preview", label: "Gemini 3.1 Pro (deep reasoning)" },
] as const;

export const IMAGE_MODELS = [
  { id: "openai/gpt-image-2.5-sunburst", label: "GPT Image 2.5 (best quality)" },
  { id: "openai/gpt-image-2.5-flare", label: "GPT Image 2.5 Flare (fastest)" },
  { id: "google/gemini-3.1-flash-image", label: "Gemini 3.1 Flash Image" },
] as const;

export const VIDEO_MODELS = [
  { id: "google/gemini-omni-1.1-flash", label: "Gemini Omni 1.1 Flash (fast, default)" },
  { id: "google/veo-3.1-fast", label: "Veo 3.1 Fast (balanced)" },
  { id: "google/veo-3.1-lite", label: "Veo 3.1 Lite (cheapest)" },
  { id: "google/veo-3.1", label: "Veo 3.1 (highest quality)" },
] as const;

export const DEFAULT_TEXT_MODEL = TEXT_MODELS[0].id;
export const DEFAULT_IMAGE_MODEL = IMAGE_MODELS[0].id;
export const DEFAULT_VIDEO_MODEL = VIDEO_MODELS[0].id;
