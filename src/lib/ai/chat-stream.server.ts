import { DEFAULT_TEXT_MODEL, type ChatMessage } from "./types";
import { resolveStoredKey, ProviderError } from "./providers.server";
import { readChatStream } from "../chat-stream";

/** Fail over only before text arrives, and cancel all provider work on Stop. */
export async function streamChatReply(messages: ChatMessage[], model: string | undefined, signal: AbortSignal, onText: (text: string) => void) {
  const gemini = await resolveStoredKey("gemini", process.env["GEMINI_API_KEY"]);
  const openai = await resolveStoredKey("openai", process.env["OPENAI_API_KEY"]);
  const gateway = await resolveStoredKey("text", process.env["TEXT_AI_API_KEY"] || process.env["LOVABLE_API_KEY"]);
  const claude = model?.startsWith("anthropic/") ? await resolveStoredKey("anthropic", process.env["ANTHROPIC_API_KEY"]) : null;
  const candidates = [
    ...(claude && model ? [{ key: claude, url: "https://api.anthropic.com/v1/chat/completions", model: model.slice(10) }] : []),
    { key: gemini, url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", model: "gemini-3.8-flash" },
    { key: openai, url: "https://api.openai.com/v1/chat/completions", model: "gpt-4o-mini" },
    { key: gateway, url: "https://ai.gateway.lovable.dev/v1/chat/completions", model: model && !model.startsWith("anthropic/") ? model : DEFAULT_TEXT_MODEL },
  ];
  let lastError: unknown;
  for (const candidate of candidates) {
    signal.throwIfAborted();
    if (!candidate.key) continue;
    let received = false;
    try {
      const attemptSignal = AbortSignal.any([signal, AbortSignal.timeout(60_000)]);
      const response = await fetch(candidate.url, {
        method: "POST",
        signal: attemptSignal,
        headers: { Authorization: `Bearer ${candidate.key}`, "x-api-key": candidate.key, "Content-Type": "application/json" },
        body: JSON.stringify({ model: candidate.model, messages, stream: true, ...(candidate.url.includes("anthropic") ? { max_tokens: 8192 } : {}) }),
      });
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        throw new ProviderError("The AI service could not complete the reply. Please try again.", 502);
      }
      const result = await readChatStream(response.body, (text) => { received = true; onText(text); }, attemptSignal);
      if (!result.text.trim()) throw new ProviderError("The AI service returned an empty reply.", 502);
      return { reply: result.text, model: candidate.model };
    } catch (error) {
      signal.throwIfAborted();
      if (received) throw error;
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new ProviderError("Chat is not configured yet.", 503);
}