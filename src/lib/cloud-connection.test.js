import { describe, expect, it } from "vitest";
import { cloudConnectionSchema } from "./cloud-connection";

const input = { projectId: "4cbbd551-5c10-459f-816c-90bfaa1ef40a", url: "https://abcdefghijklmnopqrst.supabase.co/", key: "sb_publishable_test_public" };
describe("cloud connections", () => {
  it("normalizes approved public connections", () => {
    expect(cloudConnectionSchema.parse(input).url).toBe("https://abcdefghijklmnopqrst.supabase.co");
  });
  it("rejects private keys", () => {
    expect(cloudConnectionSchema.safeParse({ ...input, key: "sb_secret_test" }).success).toBe(false);
    const key = `e30.${btoa(JSON.stringify({ role: "service_role" }))}.test`;
    expect(cloudConnectionSchema.safeParse({ ...input, key }).success).toBe(false);
  });
  it("rejects local and arbitrary server addresses", () => {
    for (const url of ["http://localhost:3001", "https://127.0.0.1", "https://example.com", "https://abcdefghijklmnopqrst.supabase.co.evil.com"]) {
      expect(cloudConnectionSchema.safeParse({ ...input, url }).success).toBe(false);
    }
  });
});