import { describe, expect, it } from "vitest";
import { domainReadiness } from "./domain-readiness";

const active = { status: "active", sslStatus: "active", records: [], errors: [] };
describe("Independent custom-domain readiness", () => {
  it("does not treat DNS verification and publication as an active SSL certificate", () => {
    const result = domainReadiness(true, true, { ...active, sslStatus: "pending" });
    expect(result.dnsVerified).toBe(true);
    expect(result.certificateActive).toBe(false);
    expect(result.ready).toBe(false);
  });
  it("does not treat an issued certificate as active hostname routing", () => {
    const result = domainReadiness(true, true, { ...active, status: "pending" });
    expect(result.certificateActive).toBe(true);
    expect(result.hostnameActive).toBe(false);
    expect(result.ready).toBe(false);
  });
  it("requires publication independently of DNS and SSL", () => {
    expect(domainReadiness(true, false, active).ready).toBe(false);
    expect(domainReadiness(true, true, active).ready).toBe(true);
  });
  it("never assumes missing hosting status or reported errors mean readiness", () => {
    expect(domainReadiness(true, true, null).ready).toBe(false);
    expect(domainReadiness(true, true, { ...active, errors: ["Origin unavailable"] }).ready).toBe(false);
  });
});