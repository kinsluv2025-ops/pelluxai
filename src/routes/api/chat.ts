import { createFileRoute } from "@tanstack/react-router";

import { GuardFailure, guardApiRequest, jsonError } from "@/lib/api-guard.server";
import { chatRequestSchema, type ChatAttachment } from "@/lib/validation";
import type { ChatContentPart, ChatMessage } from "@/lib/ai/types";

/** Lets the assistant answer data questions with a real, interactive chart. */
const CHART_SYSTEM_PROMPT = `You are Pellux AI, a helpful multimodal assistant.
When an answer involves comparisons, trends, breakdowns, distributions or any numeric data worth visualising, include exactly one fenced code block tagged "chart" containing only JSON in this shape:
{"type":"bar|line|area|pie","title":"Short title","xKey":"label","series":[{"key":"value","label":"Value"}],"data":[{"label":"Jan","value":12}]}
Rules for the chart block: valid JSON only (no comments or trailing commas), every series key present in every data row, at most 6 series and 200 rows, numeric values as numbers. Briefly explain the chart in normal prose around it. Never invent data the user did not provide unless they explicitly ask for an example.`;


/** Folds uploaded context into the final user turn as multimodal content. */
function withAttachments(
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
  attachments: ChatAttachment[] | undefined,
): ChatMessage[] {
  // Callers may not supply system instructions; treat them as user text.
  messages = messages.map((m) =>
    m.role === "system" ? { role: "user" as const, content: m.content } : m,
  );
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

        const { geminiChat, GeminiError } = await import("@/lib/ai/gemini.server");
        const { spendCredits, refundCredits, InsufficientCreditsError } = await import(
          "@/lib/credits.server"
        );

        try {
          await spendCredits(auth.userId, "chat");
        } catch (error) {
          if (error instanceof InsufficientCreditsError) return jsonError(error.message, 402);
          return jsonError("Could not check your credits. Please try again.", 502);
        }

        try {
          // SECURITY: assistant turns are only trusted when they match a reply the
          // server stored for this user's conversation; anything else is user text.
          const stored = new Set<string>();
          if (data.conversationId) {
            const { data: rows } = await auth.supabase
              .from("messages")
              .select("content")
              .eq("conversation_id", data.conversationId)
              .eq("user_id", auth.userId)
              .eq("role", "assistant");
            for (const r of rows ?? []) stored.add(r.content);
          }
          const trusted = data.messages.map((m) =>
            m.role === "assistant" && !stored.has(m.content)
              ? { role: "user" as const, content: m.content }
              : m,
          );
          const conversation = withAttachments(trusted, data.attachments);
          const { reply, model } = await geminiChat(
            conversation,
            `You are Pellux AI, a helpful workspace assistant.\n\n${CHART_SYSTEM_PROMPT}`,
          );

          // Best-effort usage accounting (never blocks the response).
          void auth.supabase.from("api_usage").insert({
            user_id: auth.userId,
            provider: "gemini",
            model,
            operation: "chat",
          });

          // Same event-stream shape the Chat screen already reads.
          const sse =
            `data: ${JSON.stringify({ choices: [{ delta: { content: reply } }] })}\n\n` +
            "data: [DONE]\n\n";
          return new Response(sse, {
            status: 200,
            headers: { "content-type": "text/event-stream", "cache-control": "no-store" },
          });
        } catch (error) {
          // The answer never arrived, so the credit goes back.
          await refundCredits(auth.userId, "chat");
          if (error instanceof GeminiError) return jsonError(error.message, error.status);
          // The browser closed the request (navigation, reload, Stop): not a failure.
          if (request.signal.aborted || (error as Error)?.name === "AbortError") {
            return new Response(null, { status: 499 });
          }
          console.error("[api/chat] unexpected failure", error);
          return jsonError("The AI service is unavailable right now. Please try again.", 502);
        }
      },
    },
  },
});
