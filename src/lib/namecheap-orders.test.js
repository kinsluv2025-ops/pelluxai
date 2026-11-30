import { describe, it, expect, vi } from "vitest";
vi.mock("./namecheap-fetch.server", () => ({ namecheapFetch: vi.fn() }));
import { parseNamecheapOrder } from "./registrar-checks.server";
describe("Namecheap orders", () => {
  it("only reports success when Namecheap confirms registration", () => {
    expect(parseNamecheapOrder('<ApiResponse Status="OK"><DomainCreateResult Registered="true" ChargedAmount="9.98" OrderID="123"/></ApiResponse>', "a.com", "registered")).toMatchObject({ ok: true, orderId: "123", charged: "9.98" });
    expect(parseNamecheapOrder('<ApiResponse Status="OK"><DomainCreateResult Registered="false"/></ApiResponse>', "a.com", "registered").ok).toBe(false);
    expect(parseNamecheapOrder('<ApiResponse Status="ERROR"><Errors><Error Number="1">Insufficient funds</Error></Errors></ApiResponse>', "a.com", "registered")).toMatchObject({ ok: false, message: "Namecheap: Insufficient funds" });
  });
  it("only reports success when Namecheap confirms renewal", () => {
    expect(parseNamecheapOrder('<ApiResponse Status="OK"><DomainRenewResult Renew="true" OrderID="9"/></ApiResponse>', "a.com", "renewed").ok).toBe(true);
    expect(parseNamecheapOrder('<ApiResponse Status="OK"><DomainRenewResult Renew="false"/></ApiResponse>', "a.com", "renewed").ok).toBe(false);
  });
});
