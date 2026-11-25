import { describe, expect, it } from "vitest";
import { readTransferSettings, transferSettingsSchema } from "./domain-transfer-settings";

describe("receiving registrar settings", () => {
  it("keeps the platform receiving service separate from any customer's source registrar", () => {
    expect(readTransferSettings('{"receivingRegistrar":"dynadot"}')).toEqual({ receivingRegistrar: "dynadot" });
    expect(transferSettingsSchema.safeParse({ receivingRegistrar: "unknown" }).success).toBe(false);
  });
  it("does not enable a receiving service before the owner configures one", () => {
    expect(readTransferSettings(null)).toEqual({ receivingRegistrar: null });
    expect(readTransferSettings("invalid")).toEqual({ receivingRegistrar: null });
  });
});