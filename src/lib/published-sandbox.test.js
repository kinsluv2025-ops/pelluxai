import { describe, expect, it } from "vitest";
import { publishedSandbox } from "./published-sandbox";

describe("published app downloads", () => {
  it("allows file saving while retaining opaque isolation on shared hosts", () => {
    const permissions = publishedSandbox().split(" ");
    expect(permissions).toContain("sandbox");
    expect(permissions).toContain("allow-downloads");
    expect(permissions).not.toContain("allow-same-origin");
    expect(permissions).not.toContain("allow-top-navigation");
  });
  it("retains origin access only for verified custom domains", () => {
    expect(publishedSandbox(true).split(" ")).toContain("allow-same-origin");
    expect(publishedSandbox(false).split(" ")).not.toContain("allow-same-origin");
  });
});