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

  const lastUser = messages[lastUserIndex];
  if (!lastUser) return messages;
  const parts: ChatContentPart[] = [
    { type: "text", text: [lastUser.content, ...textNotes].join("\n\n") },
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

        if (data.conversationId) {
          // SECURITY: the conversation must belong to the caller before replies are saved into it.
          const { data: owned } = await auth.supabase
            .from("conversations").select("id")
            .eq("id", data.conversationId).eq("user_id", auth.userId).maybeSingle();
          if (!owned) return jsonError("Conversation not found.", 404);
        }

        const { streamChatReply } = await import("@/lib/ai/chat-stream.server");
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
          // SECURITY: history comes from the server's saved messages, never client roles.
          // The client supplies only its newest user turn; any other client text is user text.
          const last = data.messages[data.messages.length - 1]!;
          let trusted: { role: "user" | "assistant"; content: string }[];
          if (data.conversationId) {
            const { data: rows } = await auth.supabase
              .from("messages")
              .select("role, content")
              .eq("conversation_id", data.conversationId)
              .eq("user_id", auth.userId)
              .in("role", ["user", "assistant"])
              .order("created_at", { ascending: false })
              .limit(60);
            const history = (rows ?? []).reverse().map((r) => ({ role: r.role === "assistant" ? ("assistant" as const) : ("user" as const), content: r.content }));
            const tail = history[history.length - 1];
            trusted = tail && tail.role === "user" && tail.content === last.content
              ? history
              : [...history, { role: "user" as const, content: last.content }];
          } else {
            trusted = data.messages.map((m) => ({ role: "user" as const, content: m.content }));
          }
          const conversation = withAttachments(trusted, data.attachments);
          const abort = new AbortController();
          const signal = AbortSignal.any([request.signal, abort.signal]);
          const encoder = new TextEncoder();
          const stream = new ReadableStream<Uint8Array>({
            start(controller) {
              let closed = false;
              let full = "";
              const send = (payload: unknown) => {
                if (!closed && !signal.aborted) controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
              };
              const ping = setInterval(() => {
                if (!closed && !signal.aborted) controller.enqueue(encoder.encode(": waiting\n\n"));
              }, 5000);
              controller.enqueue(encoder.encode(": connected\n\n"));
              void (async () => {
                try {
                  const result = await streamChatReply([
                    { role: "system", content: CHART_SYSTEM_PROMPT },
                    ...(data.model === "google/gemini-3.1-pro-preview"
                      ? [{ role: "system" as const, content: "Deep thinking mode: begin every reply with your step-by-step reasoning wrapped in <think>...</think>, then give the final answer after the closing tag." }]
                      : []),
                    ...conversation,
                  ], data.model, signal, (text) => {
                    const delta = text.slice(full.length);
                    full = text;
                    send({ choices: [{ delta: { content: delta } }] });
                  });
                  signal.throwIfAborted();
                  if (data.conversationId) {
                    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
                    // The conversation owner was checked before generation; only server output gets this role.
                    const { data: stillOwned } = await supabaseAdmin.from("conversations").select("id")
                      .eq("id", data.conversationId).eq("user_id", auth.userId).maybeSingle();
                    if (!stillOwned) throw new Error("Your reply could not be saved. Please try again.");
                    const { error } = await supabaseAdmin.from("messages").insert({
                      conversation_id: data.conversationId, user_id: auth.userId,
                      role: "assistant", content: result.reply,
                    });
                    if (error) throw new Error("Your reply could not be saved. Please try again.");
                    send({ saved: true });
                  }
                  void auth.supabase.from("api_usage").insert({ user_id: auth.userId, provider: "chat", model: result.model, operation: "chat" });
                  if (!closed && !signal.aborted) controller.enqueue(encoder.encode("data: [DONE]\n\n"));
                } catch (error) {
                  if (!full) await refundCredits(auth.userId, "chat").catch(() => undefined);
                  if (!signal.aborted) send({ error: "The reply could not be completed. Please try again." });
                } finally {
                  clearInterval(ping);
                  if (!closed) { closed = true; controller.close(); }
                }
              })();
            },
            cancel() { abort.abort(); },
          });
          return new Response(stream, {
            headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", "X-Accel-Buffering": "no" },
          });
        } catch (error) {
          // The answer never arrived, so the credit goes back.
          await refundCredits(auth.userId, "chat");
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
