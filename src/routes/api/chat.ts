import { createFileRoute } from "@tanstack/react-router";

import { GuardFailure, guardApiRequest, jsonError } from "@/lib/api-guard.server";
import { chatRequestSchema, type ChatAttachment } from "@/lib/validation";
import type { ChatContentPart, ChatMessage } from "@/lib/ai/types";

/** Lets the assistant answer data questions with a real, interactive chart. */
const CHART_SYSTEM_PROMPT = `You are Click AI, a helpful multimodal assistant.
When an answer involves comparisons, trends, breakdowns, distributions or any numeric data worth visualising, include exactly one fenced code block tagged "chart" containing only JSON in this shape:
{"type":"bar|line|area|pie","title":"Short title","xKey":"label","series":[{"key":"value","label":"Value"}],"data":[{"label":"Jan","value":12}]}
Rules for the chart block: valid JSON only (no comments or trailing commas), every series key present in every data row, at most 6 series and 200 rows, numeric values as numbers. Briefly explain the chart in normal prose around it. Never invent data the user did not provide unless they explicitly ask for an example.`;


/** Folds uploaded context into the final user turn as multimodal content. */
function withAttachments(
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
  attachments: ChatAttachment[] | undefined,
): ChatMessage[] {
  if (!attachments?.length) return messages;
  const lastUserIndex = messages.map((m) => m.role).lastIndexOf("user");
  if (lastUserIndex === -1) return messages;

  const textNotes = [
    ...attachments
      .filter((a): a is Extract<ChatAttachment, { kind: "text" }> => a.kind === "text")
      .map((a) => `Attached file "${a.name}":\n\n${a.text}`),
    // OCR transcriptions travel with the image so text-only models still see them.
    ...attachments
      .filter(
        (a): a is Extract<ChatAttachment, { kind: "image" }> =>
          a.kind === "image" && Boolean(a.ocrText?.trim()),
      )
      .map((a) => `Text extracted from image "${a.name}" (OCR):\n\n${a.ocrText}`),
  ];

  const parts: ChatContentPart[] = [
    { type: "text", text: [messages[lastUserIndex]!.content, ...textNotes].join("\n\n") },
    ...attachments
      .filter((a): a is Extract<ChatAttachment, { kind: "image" }> => a.kind === "image")
      .map((a) => ({ type: "image_url" as const, image_url: { url: a.dataUrl } })),
  ];

  return messages.map((m, i) => (i === lastUserIndex ? { role: m.role, content: parts } : m));
}

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let auth;
        let data;
        try {
          // SECURITY: auth, size cap, schema validation and rate limit in one place.
          ({ auth, data } = await guardApiRequest(request, "chat", chatRequestSchema));
        } catch (error) {
          if (error instanceof GuardFailure) return error.response;
          return jsonError("Invalid request.", 400);
        }

        const { gatewayTextProvider, ProviderError, resolveProvider } = await import(
          "@/lib/ai/providers.server"
        );

        try {
          const { model } = await resolveProvider("text", data.model);
          const conversation = withAttachments(data.messages, data.attachments);
          const upstream = await gatewayTextProvider.generateText({
            messages: conversation.some((m) => m.role === "system")
              ? conversation
              : [{ role: "system", content: CHART_SYSTEM_PROMPT }, ...conversation],
            ...(model ? { model } : {}),
            stream: true,
          });

          // Best-effort usage accounting (never blocks the response).
          void auth.supabase.from("api_usage").insert({
            user_id: auth.userId,
            provider: gatewayTextProvider.id,
            model: model ?? null,
            operation: "chat",
          });

          return new Response(upstream.body, {
            status: 200,
            headers: {
              "content-type": "text/event-stream",
              "cache-control": "no-store",
              connection: "keep-alive",
            },
          });
        } catch (error) {
          const status = error instanceof ProviderError ? error.status : 502;
          const message =
            error instanceof ProviderError
              ? error.message
              : "The AI service is unavailable right now.";
          return jsonError(message, status);
        }
      },
    },
  },
});
