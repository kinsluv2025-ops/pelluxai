import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  adSaveBlocker,
  changedAdNetworkIds,
  detectAdFormat,
  checkAdConfiguration,
  combineVerificationTags,
  legacyAdNetworks,
  normalizeAdNetworks,
  parseAdNetworksSource,
  serializeAdNetworks,
  verificationOutsideNetworks,
} from "./vibesave-ads";

const publisher = "pub-1234567890123456";
const client = `ca-${publisher}`;
const tag = `<meta name="google-adsense-account" content="${client}" />`;
const snippet = `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}" crossorigin="anonymous"></script>`;
const adsTxt = `google.com, ${publisher}, DIRECT, f08c47fec0942fa0\n`;
const adsense = { id: "adsense", name: "Google AdSense", publisherId: publisher, verificationTag: tag, snippet, placements: ["home", "results", "download"] };

describe("VibeSave ad placements", () => {
  it("keeps old networks in background mode", () => {
    expect(normalizeAdNetworks([adsense])[0].display).toBe("background");
  });
  it.each(["inpage", "banner"])("preserves %s display through saving", (display) => {
    const saved = normalizeAdNetworks([{ ...adsense, display }]);
    expect(parseAdNetworksSource(serializeAdNetworks(saved))[0].display).toBe(display);
  });
  it("falls back to background for unsupported display modes", () => {
    expect(normalizeAdNetworks([{ ...adsense, display: "fullscreen" }])[0].display).toBe("background");
  });
  it("adopts existing ads on all three views without discarding their code", () => {
    const networks = legacyAdNetworks('<meta name="20ada9fb628e09c035758bc1b33d7e27d322eb20" content="verified" />', '<script src="//nautical-hand.com/ad.js"></script>');
    expect(networks[0].name).toBe("HilltopAds");
    expect(networks[0].placements).toEqual(["home", "results", "download"]);
    expect(networks[0].snippet).toContain("nautical-hand.com");
    expect(networks[0].verificationTag).toContain("20ada9fb");
  });

  it("round-trips saved network code and selected placements", () => {
    const saved = normalizeAdNetworks([{ ...adsense, placements: ["results"] }]);
    expect(parseAdNetworksSource(serializeAdNetworks(saved))).toEqual(saved);
  });

  it("keeps snippets containing array terminators intact", () => {
    const saved = normalizeAdNetworks([{ ...adsense, snippet: "<script>const values = [1];</script>" }]);
    expect(parseAdNetworksSource(serializeAdNetworks(saved))[0].snippet).toContain("const values = [1];");
  });

  it("keeps the reusable HilltopAds template active on every view", () => {
    const source = readFileSync(new URL("../project-templates/vibesave/ad-networks.ts.txt", import.meta.url), "utf8");
    expect(parseAdNetworksSource(source)[0].placements).toEqual(["home", "results", "download"]);
  });

  it("rejects duplicate network IDs", () => {
    expect(() => normalizeAdNetworks([adsense, adsense])).toThrow("Duplicate network ID");
  });

  it("keeps unrelated verification tags when combining network tags", () => {
    const other = '<meta name="google-site-verification" content="other" />';
    expect(verificationOutsideNetworks(`${other}\n${tag}`, [adsense])).toBe(other);
    expect(combineVerificationTags(other, [adsense])).toBe(`${other}\n${tag}`);
  });
});

describe("VibeSave ad configuration checker", () => {
  it("blocks saving only new URL and format validation errors", () => {
    expect(adSaveBlocker([{ level: "error", code: "ad-url-unreachable", network: "HilltopAds", message: "HTTP 404" }])).toEqual(expect.objectContaining({ code: "ad-url-unreachable" }));
    expect(adSaveBlocker([{ level: "error", code: "ad-format-mismatch", network: "HilltopAds", message: "Wrong display" }])).toEqual(expect.objectContaining({ code: "ad-format-mismatch" }));
    expect(adSaveBlocker([{ level: "warning", code: "missing-verification", network: "HilltopAds", message: "Add tag" }])).toBeUndefined();
  });

  it("lets an edit save when the only problem is on a card that was not changed", () => {
    const card = (id, snippet, display = "background") => ({ id, name: id, publisherId: "", verificationTag: "", snippet, placements: ["home"], display });
    const saved = [card("old-card", "<script src=\"https://a.example/1.js\"></script>"), card("edited", "<script src=\"https://b.example/1.js\"></script>")];
    const next = [saved[0], card("edited", "<script src=\"https://b.example/2.js\"></script>"), card("new-card", "<script src=\"https://c.example/1.js\"></script>")];
    expect(changedAdNetworkIds(saved, next)).toEqual(["edited", "new-card"]);
    expect(changedAdNetworkIds(saved, [card("old-card", saved[0].snippet, "inpage"), saved[1]])).toEqual(["old-card"]);
    expect(changedAdNetworkIds(saved, [{ ...saved[0], name: "Renamed", placements: [] }, saved[1]])).toEqual([]);

    const staleProblem = { level: "error", code: "ad-url-unreachable", network: "old-card", networkId: "old-card", message: "No public DNS address" };
    expect(adSaveBlocker([staleProblem], changedAdNetworkIds(saved, next))).toBeUndefined();
    const editedProblem = { ...staleProblem, network: "edited", networkId: "edited" };
    expect(adSaveBlocker([staleProblem, editedProblem], changedAdNetworkIds(saved, next))).toEqual(editedProblem);
    const mismatch = { level: "error", code: "ad-format-mismatch", network: "new-card", networkId: "new-card", message: "Wrong display" };
    expect(adSaveBlocker([mismatch], changedAdNetworkIds(saved, next))).toEqual(mismatch);
    const overall = { level: "error", code: "ad-url-too-many", network: "Ad networks", message: "Too many" };
    expect(adSaveBlocker([overall], [])).toEqual(overall);
  });

  it("accepts a complete AdSense setup", () => {
    expect(checkAdConfiguration({ networks: [adsense], verification: tag, adsTxt })).toEqual([
      expect.objectContaining({ level: "pass", code: "configuration-valid" }),
    ]);
  });

  it("rejects a malformed publisher ID", () => {
    const checks = checkAdConfiguration({ networks: [{ ...adsense, publisherId: "pub-123" }], verification: tag, adsTxt });
    expect(checks).toContainEqual(expect.objectContaining({ code: "invalid-publisher", level: "error" }));
  });

  it("detects duplicate ads.txt entries and reports both lines", () => {
    const checks = checkAdConfiguration({ networks: [adsense], verification: tag, adsTxt: `${adsTxt}${adsTxt}` });
    expect(checks).toContainEqual(expect.objectContaining({ code: "duplicate-ads-txt", message: expect.stringContaining("lines 1 and 2") }));
  });

  it("flags a missing verification tag and snippet", () => {
    const checks = checkAdConfiguration({ networks: [{ ...adsense, verificationTag: "", snippet: "" }], verification: "", adsTxt });
    expect(checks).toContainEqual(expect.objectContaining({ code: "missing-verification", level: "error" }));
    expect(checks).toContainEqual(expect.objectContaining({ code: "missing-snippet", level: "error" }));
  });

  it("flags a missing AdSense ads.txt seller line", () => {
    const checks = checkAdConfiguration({ networks: [adsense], verification: tag, adsTxt: "" });
    expect(checks).toContainEqual(expect.objectContaining({ code: "missing-ads-txt", message: expect.stringContaining(publisher) }));
  });
});

 describe("image banner settings", () => {
  it("detects a linked image as a banner", () => {
    expect(detectAdFormat('<a href="https://hilltopads.com/?ref=417593"><img src="https://static.hilltopads.com/other/banners/pub/huge_income/728x90.gif"></a>')).toBe("banner");
  });
  it("preserves the six-hour cap across Admin save and reload", () => {
    const networks = normalizeAdNetworks([{ ...adsense, display: "banner", frequencyHours: 6 }]);
    expect(parseAdNetworksSource(serializeAdNetworks(networks))[0].frequencyHours).toBe(6);
  });
  it.each([-1, 169, 1.5, "bad"])("rejects invalid interval %s", (frequencyHours) => {
    expect(() => normalizeAdNetworks([{ ...adsense, frequencyHours }])).toThrow("whole number");
  });
  it("preserves the once-per-session cap across Admin save and reload", () => {
    const networks = normalizeAdNetworks([{ ...adsense, id: "adsterra-popunder", display: "background", oncePerSession: true }]);
    expect(parseAdNetworksSource(serializeAdNetworks(networks))[0].oncePerSession).toBe(true);
    const uncapped = normalizeAdNetworks([{ ...adsense, oncePerSession: false }]);
    expect(parseAdNetworksSource(serializeAdNetworks(uncapped))[0].oncePerSession).toBeUndefined();
  });
 });
