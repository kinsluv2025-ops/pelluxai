import { createParser } from "eventsource-parser";
import { flushSync } from "react-dom";

type ImagePayload = { type?: string; b64_json?: string; error?: { message?: string } };

async function responseError(response: Response) {
  const raw = await response.text().catch(() => "");
  try {
    const parsed = JSON.parse(raw) as { error?: string | { message?: string }; message?: string };
    if (typeof parsed.error === "string") return parsed.error;
    return parsed.error?.message ?? parsed.message ?? `Image editing failed (${response.status}).`;
  } catch {
    return raw || `Image editing failed (${response.status}).`;
  }
}

export async function streamImage(
  endpoint: string,
  input: FormData,
  onFrame: (dataUrl: string, isFinal: boolean) => void,
  headers: HeadersInit,
) {
  const send = (stream: boolean) => {
    const form = new FormData();
    input.forEach((value, name) => form.append(name, value));
    form.set("stream", String(stream));
    return fetch(endpoint, { method: "POST", headers, body: form });
  };

  const response = await send(true);
  if (!response.ok || !response.body) throw new Error(await responseError(response));

  let sawEvent = false;
  let completed = false;
  let terminalError: string | undefined;
  const parser = createParser({
    onEvent(event) {
      let payload: ImagePayload | undefined;
      try {
        payload = JSON.parse(event.data) as ImagePayload;
      } catch {
        return;
      }
      if (event.event === "error" || payload.type === "error") {
        sawEvent = true;
        terminalError = payload.error?.message ?? "Image editing failed.";
        return;
      }
      const type = event.event || payload.type;
      const relevant =
        type === "image_generation.partial_image" ||
        type === "image_generation.completed" ||
        type === "image_edit.partial_image" ||
        type === "image_edit.completed";
      if (!relevant) return;
      sawEvent = true;
      if (!payload.b64_json) {
        terminalError = "The provider returned an empty image.";
        return;
      }
      const final = type?.endsWith(".completed") ?? false;
      flushSync(() => onFrame(`data:image/png;base64,${payload.b64_json}`, final));
      if (final) completed = true;
    },
  });

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    while (true) {
      let chunk: ReadableStreamReadResult<string>;
      try {
        chunk = await reader.read();
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") throw error;
        // Keep reading through trailing bytes, but a broken connection after a
        // terminal event must not discard an image or hide the provider error.
        if (terminalError || completed) break;
        if (sawEvent) throw new Error("The connection was interrupted before the image finished. Your original uploads are still here; try the edit again.");
        break;
      }
      if (chunk.done) break;
      parser.feed(chunk.value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  if (terminalError) throw new Error(terminalError);
  if (completed) return;
  if (sawEvent) throw new Error("The image stream ended before the edit was finished.");

  const replay = await send(false);
  if (!replay.ok) throw new Error(await responseError(replay));
  const json = (await replay.json()) as { data?: Array<{ b64_json?: string; url?: string }> };
  const result = json.data?.[0];
  const url = result?.url ?? (result?.b64_json ? `data:image/png;base64,${result.b64_json}` : undefined);
  if (!url) throw new Error("The image provider returned no finished image.");
  onFrame(url, true);
}