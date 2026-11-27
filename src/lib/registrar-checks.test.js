import { describe, expect, it } from "vitest";
import { cleanDomain, parseGodaddyCheck, parseNamecheapCheck, parsePorkbunCheck, transferEligibility } from "./registrar-checks";

describe("registrar checks", () => {
  it("normalises domains and rejects junk", () => {
    expect(cleanDomain("https://www.VibeSave.com/path")).toBe("vibesave.com");
    expect(cleanDomain("not a domain")).toBeNull();
  });
  it("reads availability from each registrar", () => {
    expect(parseNamecheapCheck('<ApiResponse Status="OK"><DomainCheckResult Domain="a.com" Available="true" IsPremiumName="false"/></ApiResponse>', "a.com").available).toBe(true);
    expect(() => parseNamecheapCheck('<ApiResponse Status="ERROR"><Error Number="1">Bad key</Error></ApiResponse>', "a.com")).toThrow("Bad key");
    expect(parseGodaddyCheck({ available: false, price: 11990000, currency: "USD" }, "a.com")).toMatchObject({ available: false, price: 11.99 });
    expect(parsePorkbunCheck({ status: "SUCCESS", response: { avail: "yes", price: "9.73" } }, "a.com")).toMatchObject({ available: true, price: 9.73 });
  });
  it("blocks transfers that are locked, new or unregistered", () => {
    const now = Date.parse("2026-11-27");
    expect(transferEligibility(null, "x.com").eligible).toBe(false);
    expect(transferEligibility({ status: ["client transfer prohibited"], events: [] }, "x.com", now).eligible).toBe(false);
    expect(transferEligibility({ status: ["active"], events: [{ eventAction: "registration", eventDate: "2026-11-01" }] }, "x.com", now).eligible).toBe(false);
    expect(transferEligibility({ status: ["active"], events: [{ eventAction: "registration", eventDate: "2020-01-01" }] }, "x.com", now).eligible).toBe(true);
  });
});

import { cleanAuthCode, parseNamecheapTransfer, parseDynadotTransfer } from './registrar-checks';
describe('live transfer helpers', () => {
  it('rejects empty or unsafe authorization codes', () => {
    expect(cleanAuthCode('')).toBeNull();
    expect(cleanAuthCode('a b c d')).toBeNull();
    expect(cleanAuthCode('Xy7#kP2!')).toBe('Xy7#kP2!');
  });
  it('reports Namecheap success only when Transfer="true"', () => {
    expect(parseNamecheapTransfer('<DomainTransferCreateResult DomainName="a.com" Transfer="true" TransferID="15" />', 'a.com')).toMatchObject({ ok: true, orderId: '15' });
    expect(parseNamecheapTransfer('<Errors><Error Number="1">Invalid EPP code</Error></Errors>', 'a.com')).toMatchObject({ ok: false, message: 'Invalid EPP code' });
  });
  it('reports Dynadot failure messages', () => {
    expect(parseDynadotTransfer({ TransferResponse: { Status: 'success', OrderId: 9 } }, 'a.com').ok).toBe(true);
    expect(parseDynadotTransfer({ TransferResponse: { Status: 'error', Error: 'bad auth' } }, 'a.com')).toMatchObject({ ok: false, message: 'bad auth' });
  });
});
