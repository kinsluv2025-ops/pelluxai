import { afterEach, expect, test } from "bun:test";
import { streamImage } from "./stream-image";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

function brokenStream(events: string) {
  return new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(events));
      setTimeout(() => controller.error(new TypeError("Network connection lost.")), 5);
    },
  }));
}

test("a finished image survives a trailing connection failure without another edit", async () => {
  let requests = 0;
  globalThis.fetch = (async () => {
    requests++;
    return brokenStream('event: image_edit.completed\ndata: {"b64_json":"finished"}\n\n');
  }) as typeof fetch;
  const frames: Array<[string, boolean]> = [];
  await streamImage("/api/edit-image", new FormData(), (url, final) => frames.push([url, final]), {});
  expect(frames).toEqual([["data:image/png;base64,finished", true]]);
  expect(requests).toBe(1);
});

test("a terminal provider error is preserved when the connection then fails", async () => {
  let requests = 0;
  globalThis.fetch = (async () => {
    requests++;
    return brokenStream('event: error\ndata: {"type":"error","error":{"message":"Editing is unavailable."}}\n\n');
  }) as typeof fetch;
  await expect(streamImage("/api/edit-image", new FormData(), () => {}, {})).rejects.toThrow("Editing is unavailable.");
  expect(requests).toBe(1);
});

test("an interrupted partial image never counts as success or triggers a second edit", async () => {
  let requests = 0;
  globalThis.fetch = (async () => {
    requests++;
    return brokenStream('event: image_edit.partial_image\ndata: {"b64_json":"preview"}\n\n');
  }) as typeof fetch;
  await expect(streamImage("/api/edit-image", new FormData(), () => {}, {})).rejects.toThrow("before the image finished");
  expect(requests).toBe(1);
});

test("zero-event recovery preserves uploads and retries only once without streaming", async () => {
  const forms: FormData[] = [];
  globalThis.fetch = (async (_url, init) => {
    if (!(init?.body instanceof FormData)) throw new Error("Expected multipart");
    forms.push(init.body);
    return forms.length === 1 ? brokenStream(": open\n\n") : Response.json({ data: [{ b64_json: "recovered" }] });
  }) as typeof fetch;
  const form = new FormData();
  form.append("media", new File(["upload"], "original.png", { type: "image/png" }));
  form.set("prompt", "Fix lighting");
  const frames: string[] = [];
  await streamImage("/api/edit-image", form, (url) => frames.push(url), {});
  expect(forms.map((item) => item.get("stream"))).toEqual(["true", "false"]);
  expect(forms[1]?.get("prompt")).toBe("Fix lighting");
  const upload = forms[1]?.get("media");
  expect(upload instanceof File && await upload.text()).toBe("upload");
  expect(frames).toEqual(["data:image/png;base64,recovered"]);
});