import { afterEach, expect, mock, test } from "bun:test";
let useOwnKey = false;
mock.module("@/lib/ai/providers.server", () => ({
  ProviderError: class extends Error {
  },
  readProviderSettings: async () => ({ image: { enabled: true } }),
  isProviderCoolingDown: () => false,
  noteProviderFailure: () => {},
  resolveStoredKey: async (kind) => kind === "openai" ? useOwnKey ? "test-key" : "" : kind === "image" ? "test-gateway-key" : ""
}));
const { editUploadedMedia } = await import("./image-gateway.server");
const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});
for (const ownKey of [false, true]) {
  for (const count of [1, 2]) {
    test(`${ownKey ? "own key" : "gateway"} sends ${count} image(s) using image[]`, async () => {
      useOwnKey = ownKey;
      let requests = 0;
      globalThis.fetch = mock(async (_url, init) => {
        requests++;
        const body = init?.body;
        expect(body instanceof FormData).toBe(true);
        if (!(body instanceof FormData))
          throw new Error("Expected multipart upload");
        expect(body.getAll("image")).toHaveLength(0);
        const files = body.getAll("image[]");
        expect(files).toHaveLength(count);
        expect(await files[0].text()).toBe("first image");
        if (count === 2)
          expect(await files[1].text()).toBe("second image");
        return Response.json({ data: [{ b64_json: "result" }] });
      });
      const response = await editUploadedMedia({
        file: new File(["first image"], "first.png", { type: "image/png" }),
        extraFiles: count === 2 ? [new File(["second image"], "second.png", { type: "image/png" })] : [],
        kind: "image",
        prompt: "Enhance quality",
        stream: false
      });
      expect(response.status).toBe(200);
      expect(requests).toBe(1);
    });
  }
}
