import { describe, expect, it } from "vitest";
import { inspectDomainDns, canAutomaticallyActivateDomain } from "./project-domain-dns.server";

const records = [{ type: "A", name: "getdomain.com", value: "104.21.88.86" }, { type: "TXT", name: "_pelluxai.getdomain.com", value: "pellux_verify=expected-proof" }];
function dns(addresses, proof = '"pellux_verify=expected-proof"') {
  return async url => {
    const query = new URL(url);
    const isTxt = query.searchParams.get("type") === "TXT";
    return Response.json({ Status: 0, Answer: isTxt ? (proof ? [{ type: 16, data: proof }] : []) : addresses.map(data => ({ type: 1, data })) });
  };
}
describe("GetDomain DNS verification", () => {
  it("requires explicitly configured routing and ownership proof before automatic activation", () => {
    expect(canAutomaticallyActivateDomain("getdomain.com", records)).toBe(true);
    expect(canAutomaticallyActivateDomain("getdomain.com", records.filter(record => record.type === "A"))).toBe(false);
    expect(canAutomaticallyActivateDomain("other.example", records)).toBe(false);
  });
  it("does not enable the custom origin until both the hosting A record and ownership TXT record resolve", async () => {
    expect((await inspectDomainDns("getdomain.com", records, dns(["104.21.88.86"], ""))).verified).toBe(false);
    expect((await inspectDomainDns("getdomain.com", records, dns([]))).verified).toBe(false);
    expect((await inspectDomainDns("getdomain.com", records, dns(["104.21.88.86"]))).verified).toBe(true);
  });
  it("rejects conflicting A records even when one address is correct", async () => {
    expect((await inspectDomainDns("getdomain.com", records, dns(["104.21.88.86", "192.0.2.1"]))).verified).toBe(false);
  });
  it("never treats absent ownership instructions as successful ownership verification", async () => {
    expect((await inspectDomainDns("getdomain.com", [], dns(["104.21.88.86"]))).verified).toBe(false);
    expect((await inspectDomainDns("getdomain.com", records.filter(record => record.type === "A"), dns(["104.21.88.86"]))).verified).toBe(false);
  });
  it("does not clear saved verification on a resolver outage", async () => {
    const result = await inspectDomainDns("getdomain.com", records, async () => { throw new Error("timeout"); });
    expect(result.available).toBe(false);
    expect(result.verified).toBe(false);
  });
});
import { pelluxDnsRecords } from "./project-domain-dns.server";
describe("Pellux records for every project", () => {
  it("gives a root domain 4 A records and 2 _pelluxai TXT records tied to the project ID", () => {
    expect(pelluxDnsRecords("getdomain.com", "p1")).toEqual([
      { type: "A", name: "getdomain.com", value: "104.21.88.86" },
      { type: "A", name: "getdomain.com", value: "172.67.174.83" },
      { type: "A", name: "www.getdomain.com", value: "104.21.88.86" },
      { type: "A", name: "www.getdomain.com", value: "172.67.174.83" },
      { type: "TXT", name: "_pelluxai.getdomain.com", value: "pellux_verify=p1" },
      { type: "TXT", name: "_pelluxai.www.getdomain.com", value: "pellux_verify=p1" },
    ]);
  });
  it("gives a subdomain only its own A and TXT record", () => {
    expect(pelluxDnsRecords("app.site.com", "p2").length).toBe(3);
  });
});
