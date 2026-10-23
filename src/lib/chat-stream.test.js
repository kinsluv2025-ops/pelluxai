import { expect, test } from "bun:test";
import { readChatStream } from "./chat-stream";
const encoder = new TextEncoder();
function stream(chunks) { return new ReadableStream({ start(c) { for (const chunk of chunks) c.enqueue(encoder.encode(chunk)); c.close(); } }); }
test("full reply replaces waiting across split frames and final line without newline", async () => {
  const updates = [];
  const result = await readChatStream(stream(['data: {"choices":[{"delta":{"cont', 'ent":"Welcome "}}]}\n\ndata: {"choices":[{"delta":{"content":"baby!"}}]}\n\ndata: {"saved":true}\n\ndata: [DONE]']), text => updates.push(text));
  expect(result).toEqual({ text: "Welcome baby!", saved: true });
  expect(updates).toEqual(["Welcome ", "Welcome baby!"]);
});
test("Stop preserves received text and cancels the reader", async () => {
  const controller = new AbortController(); let partial = ""; let canceled = false;
  const body = new ReadableStream({ start(c) { c.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"Partial reply"}}]}\n\n')); }, cancel() { canceled = true; } });
  await expect(readChatStream(body, text => { partial = text; controller.abort(); }, controller.signal)).rejects.toThrow();
  expect(partial).toBe("Partial reply"); expect(canceled).toBe(true);
});
test("provider errors end waiting rather than counting as success", async () => {
  await expect(readChatStream(stream(['data: {"error":"Try again"}\n\n']), () => {})).rejects.toThrow("Try again");
});