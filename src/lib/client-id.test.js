import { afterEach, describe, expect, it, vi } from "vitest";
import { createClientId } from "./client-id";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
afterEach(() => vi.unstubAllGlobals());

describe("browser correlation IDs", () => {
  it("uses native UUID generation when available", () => {
    const id = "12345678-1234-4567-89ab-123456789abc";
    vi.stubGlobal("crypto", { randomUUID: () => id });
    expect(createClientId()).toBe(id);
  });
  it("uses random bytes when older Safari has no randomUUID", () => {
    const getRandomValues = vi.fn(bytes => bytes.fill(255));
    vi.stubGlobal("crypto", { getRandomValues });
    expect(createClientId()).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff");
    expect(getRandomValues).toHaveBeenCalledOnce();
  });
  it("falls back when native UUID generation throws", () => {
    vi.stubGlobal("crypto", { randomUUID: () => { throw new Error("Blocked"); }, getRandomValues: bytes => bytes.fill(0) });
    expect(createClientId()).toBe("00000000-0000-4000-8000-000000000000");
  });
  it("still generates IDs when Web Crypto is unavailable", () => {
    vi.stubGlobal("crypto", undefined);
    const ids = Array.from({ length: 100 }, () => createClientId());
    expect(ids.every(id => uuid.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(100);
  });
  it("still generates IDs when random bytes are blocked", () => {
    vi.stubGlobal("crypto", { getRandomValues: () => { throw new Error("Blocked"); } });
    expect(createClientId()).toMatch(uuid);
  });
});