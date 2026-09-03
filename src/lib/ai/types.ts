// Provider-independent AI contracts. The UI and server functions depend on
// these interfaces only, so a provider can be swapped without a rewrite.

export type ChatRole = "system" | "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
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
  }): Promise<{ id: string; status: string }>;
  getVideoStatus(id: string): Promise<{ id: string; status: string; url?: string | undefined }>;
}

export const TEXT_MODELS = [
  { id: "google/gemini-2.5-flash", label: "Gemini 2.5 Flash (fast, default)" },
  { id: "google/gemini-2.5-pro", label: "Gemini 2.5 Pro (deep reasoning)" },
  { id: "openai/gpt-5-mini", label: "GPT-5 Mini" },
] as const;

export const IMAGE_MODELS = [
  { id: "google/gemini-2.5-flash-image", label: "Gemini 2.5 Flash Image" },
] as const;

export const VIDEO_MODELS = [{ id: "provider-default", label: "Provider default" }] as const;

export const DEFAULT_TEXT_MODEL = TEXT_MODELS[0].id;
export const DEFAULT_IMAGE_MODEL = IMAGE_MODELS[0].id;
