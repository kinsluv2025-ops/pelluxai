/** Read OpenAI-compatible SSE without losing split frames or the final line. */
export async function readChatStream(
  body: ReadableStream<Uint8Array>,
  onText: (text: string) => void,
  signal?: AbortSignal,
) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  let finished = false;
  let saved = false;
  function line(value: string) {
    if (!value.startsWith("data:")) return;
    const payload = value.slice(5).trim();
    if (!payload) return;
    if (payload === "[DONE]") { finished = true; return; }
    const event = JSON.parse(payload) as {
      error?: { message?: string } | string;
      saved?: boolean;
      choices?: Array<{ delta?: { content?: string } }>;
    };
    if (event.error) throw new Error(typeof event.error === "string" ? event.error : event.error.message || "The reply could not be completed.");
    if (event.saved) saved = true;
    const delta = event.choices?.[0]?.delta?.content;
    if (delta) { text += delta; onText(text); }
  }
  try {
    while (!finished) {
      signal?.throwIfAborted();
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const value of lines) line(value);
      if (done) { if (buffer.trim()) line(buffer); break; }
    }
    signal?.throwIfAborted();
    if (!finished) throw new Error("The connection ended before the reply finished.");
    return { text, saved };
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}