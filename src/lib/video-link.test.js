import { afterAll, describe, expect, it } from "bun:test";
import { signVideoUrl, verifyVideoSignature } from "./video-link.server";

const originalSecret = process.env["SUPABASE_SERVICE_ROLE_KEY"];
process.env["SUPABASE_SERVICE_ROLE_KEY"] = "local-test-signing-secret-not-a-real-key";
afterAll(() => {
  if (originalSecret === undefined) delete process.env["SUPABASE_SERVICE_ROLE_KEY"];
  else process.env["SUPABASE_SERVICE_ROLE_KEY"] = originalSecret;
});
const id = "11111111-2222-4333-8444-555555555555";

describe("all-provider video links", () => {
  it("replaces a direct provider URL with a generation-bound signed link", async () => {
    const signed = await signVideoUrl("https://provider.example/private.mp4?token=upstream", id);
    expect(signed).toStartWith(`/api/public/video/${id}?`);
    expect(signed).not.toContain("provider.example");
    expect(signed).not.toContain("upstream");
    if (!signed) throw new Error("Missing signed link");
    const query = new URL(signed, "https://pelluxai.com").searchParams;
    expect(await verifyVideoSignature(id, query.get("exp"), query.get("sig"))).toBe(true);
    expect(await verifyVideoSignature("99999999-2222-4333-8444-555555555555", query.get("exp"), query.get("sig"))).toBe(false);
  });
  it("never passes through a provider URL without a saved generation ID", async () => {
    expect(await signVideoUrl("https://provider.example/private.mp4")).toBeNull();
  });
  it("keeps legacy gateway links signed", async () => {
    expect(await signVideoUrl("/api/public/video/video_1234567890abcdef")).toStartWith("/api/public/video/video_1234567890abcdef?exp=");
  });
});