export const AD_PLACEMENTS = ["home", "results", "download"] as const;
export type AdPlacement = (typeof AD_PLACEMENTS)[number];

export type AdNetwork = {
  id: string;
  name: string;
  publisherId: string;
  verificationTag: string;
  snippet: string;
  placements: AdPlacement[];
  display?: "background" | "inpage" | "banner";
  frequencyHours?: number;
  oncePerSession?: boolean;
};

export type AdCheck = {
  level: "error" | "warning" | "pass";
  code: string;
  network: string;
  message: string;
  networkId?: string;
};

export type AdFormat = "popunder" | "inpage" | "banner" | "unknown";

export const AD_FORMAT_LABELS: Record<Exclude<AdFormat, "unknown">, string> = {
  popunder: "Popunder",
  inpage: "In-Page Push",
  banner: "Banner",
};

/** Extract literal script addresses from both HTML tags and the usual dynamic loader. */
export function extractAdScriptUrls(snippet: string): string[] {
  const source = snippet.replace(/\\\//g, "/");
  const candidates: string[] = [];
  for (const match of source.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) candidates.push(match[1] ?? "");
  for (const match of source.matchAll(/\.src\s*=\s*["']([^"']+)["']/gi)) candidates.push(match[1] ?? "");
  const urls: string[] = [];
  for (const candidate of candidates) {
    try {
      const url = new URL(candidate.trim(), "https://ad-script.invalid");
      if (url.hostname === "ad-script.invalid" || !["http:", "https:"].includes(url.protocol)) continue;
      if (!urls.includes(url.href)) urls.push(url.href);
    } catch { /* The URL checker reports malformed literal addresses separately when present. */ }
  }
  return urls;
}

/** Provider loaders often declare their format only in the downloaded JavaScript. */
export function detectAdFormat(...sources: string[]): AdFormat {
  const source = sources.join("\n").slice(0, 400_000);
  const declared = source.match(/["']?type["']?\s*:\s*["'](popunder|pop-under|in[-_ ]?page[-_ ]?push|inpage|banner)["']/i)?.[1]?.toLowerCase();
  if (declared) return declared === "banner" ? "banner" : declared === "popunder" || declared === "pop-under" ? "popunder" : "inpage";
  if (/in[-_ ]?page[-_ ]?push|inpage[-_ ]?push/i.test(source)) return "inpage";
  if (/popunder|pop-under/i.test(source)) return "popunder";
  if (/<a\b[^>]*href=[^>]*>[\s\S]*?<img\b/i.test(source)) return "banner";
  if (/banner[-_ ]?(?:ad|format|zone)|ad[-_ ]?banner|<ins\b[^>]*adsbygoogle/i.test(source)) return "banner";
  return "unknown";
}

const ALL_PLACEMENTS: AdPlacement[] = [...AD_PLACEMENTS];
const adsenseScript = /<script\b[^>]*adsbygoogle\.js[^>]*>\s*<\/script>\s*/i;
const adsenseMeta = /<meta\b[^>]*name=["']google-adsense-account["'][^>]*>/i;

function text(value: unknown, limit: number, label: string): string {
  const result = String(value ?? "").trim();
  if (result.length > limit) throw new Error(`${label} must be ${limit.toLocaleString()} characters or fewer.`);
  return result;
}

export function normalizeAdNetworks(input: unknown): AdNetwork[] {
  if (!Array.isArray(input)) throw new Error("Ad networks must be a list.");
  if (input.length > 12) throw new Error("You can configure up to 12 ad networks.");
  const ids = new Set<string>();
  let totalCode = 0;
  return input.map((raw, index) => {
    const value = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const id = text(value["id"], 60, "Network ID") || `network-${index + 1}`;
    if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error("Network IDs can contain only letters, numbers, dashes and underscores.");
    if (ids.has(id)) throw new Error(`Duplicate network ID: ${id}.`);
    ids.add(id);
    const placements = Array.isArray(value["placements"])
      ? AD_PLACEMENTS.filter((place) => (value["placements"] as unknown[]).includes(place))
      : ALL_PLACEMENTS;
    const verificationTag = text(value["verificationTag"], 20_000, "Verification tag");
    const snippet = text(value["snippet"], 100_000, "Ad snippet");
    totalCode += verificationTag.length + snippet.length;
    if (totalCode > 140_000) throw new Error("Keep all ad network code under 140,000 characters in total.");
    const frequencyHours = Number(value["frequencyHours"] ?? 0);
    if (!Number.isInteger(frequencyHours) || frequencyHours < 0 || frequencyHours > 168) throw new Error("Show again after must be a whole number from 0 to 168 hours.");
    const oncePerSession = value["oncePerSession"] === true;
    return {
      id,
      name: text(value["name"], 60, "Network name") || `Ad network ${index + 1}`,
      publisherId: text(value["publisherId"], 40, "Publisher ID"),
      verificationTag,
      snippet,
      placements: [...placements],
      frequencyHours,
      ...(oncePerSession ? { oncePerSession: true } : {}),
      display: value["display"] === "inpage" || value["display"] === "banner" ? value["display"] : "background",
    };
  });
}

export function serializeAdNetworks(networks: AdNetwork[]): string {
  return `// Saved from VibeSave Admin. Snippets run only on the selected views.\nexport type AdPlacement = 'home' | 'results' | 'download';\nexport type AdNetwork = {\n  id: string;\n  name: string;\n  publisherId: string;\n  verificationTag: string;\n  snippet: string;\n  placements: AdPlacement[];\n  display?: 'background' | 'inpage' | 'banner';\n  frequencyHours?: number;\n  oncePerSession?: boolean;\n};\n\nconst networks: AdNetwork[] = ${JSON.stringify(networks, null, 2)};\nexport default networks;\n`;
}

export function parseAdNetworksSource(source: string): AdNetwork[] {
  try {
    const declaration = source.match(/const\s+networks[^=]*=\s*(\[[\s\S]*\]);/);
    if (declaration?.[1]) return normalizeAdNetworks(JSON.parse(declaration[1]));
    const marker = source.indexOf("export default ");
    if (marker < 0) return [];
    return normalizeAdNetworks(JSON.parse(source.slice(marker + 15).replace(/;\s*$/, "")));
  } catch {
    return [];
  }
}

export function legacyAdNetworks(verification: string, ads: string): AdNetwork[] {
  const networks: AdNetwork[] = [];
  const publisherId = verification.match(/ca-(pub-\d{10,20})/i)?.[1] ?? "";
  const adsenseTag = verification.match(adsenseMeta)?.[0] ?? "";
  const adsenseSnippet = ads.match(adsenseScript)?.[0].trim() ?? "";
  if (publisherId || adsenseTag || adsenseSnippet) {
    networks.push({ id: "adsense", name: "Google AdSense", publisherId, verificationTag: adsenseTag, snippet: adsenseSnippet, placements: ALL_PLACEMENTS });
  }
  const remaining = ads.replace(adsenseScript, "").trim();
  if (remaining) {
    const hilltop = /hilltopads|nautical-hand\.com/i.test(remaining);
    const tag = hilltop ? verification.match(/<meta\b[^>]*name=["'][a-f0-9]{32,64}["'][^>]*>/i)?.[0] ?? "" : "";
    networks.push({ id: hilltop ? "hilltopads" : "other-network", name: hilltop ? "HilltopAds" : "Other ad network", publisherId: "", verificationTag: tag, snippet: remaining, placements: ALL_PLACEMENTS });
  }
  return networks;
}

export function verificationOutsideNetworks(verification: string, networks: AdNetwork[]): string {
  const owned = new Set(networks.map((network) => network.verificationTag.trim()).filter(Boolean));
  return verification.split(/\r?\n/).filter((line) => !owned.has(line.trim())).join("\n").trim();
}

export function combineVerificationTags(otherTags: string, networks: AdNetwork[]): string {
  const tags = [otherTags.trim(), ...networks.map((network) => network.verificationTag.trim())].filter(Boolean);
  return [...new Set(tags)].join("\n");
}

/** Cards whose ad code or display differs from the saved copy; only these may block a save. */
export function changedAdNetworkIds(saved: AdNetwork[], next: AdNetwork[]): string[] {
  return next.filter((network) => {
    const before = saved.find((item) => item.id === network.id);
    return !before || before.snippet !== network.snippet || (before.display ?? "background") !== (network.display ?? "background");
  }).map((network) => network.id);
}

/** With `changedIds`, a problem on an untouched card stays a visible finding instead of blocking edits to other cards. */
export function adSaveBlocker(checks: AdCheck[], changedIds?: string[]): AdCheck | undefined {
  return checks.find((check) => check.level === "error"
    && (check.code.startsWith("ad-url-") || check.code === "ad-format-mismatch")
    && (!changedIds || !check.networkId || changedIds.includes(check.networkId)));
}

function isAdsense(network: AdNetwork): boolean {
  return network.id === "adsense" || /adsense/i.test(network.name) || /adsbygoogle\.js|google-adsense-account/i.test(`${network.snippet}\n${network.verificationTag}`);
}

function duplicateCodeIdentities(value: string, kind: "ad" | "verification"): string[] {
  const normalized = value.replace(/\\\//g, "/").replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  const identities = [`code:${normalized}`];
  if (kind === "ad") {
    for (const url of extractAdScriptUrls(normalized)) identities.push(`script:${url}`);
  } else {
    for (const match of normalized.matchAll(/<meta\b[^>]*>/gi)) {
      const tag = match[0];
      const name = tag.match(/\bname\s*=\s*["']([^"']+)["']/i)?.[1]?.trim().toLowerCase();
      const content = tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i)?.[1]?.trim();
      if (name && content) identities.push(`meta:${name}:${content}`);
    }
  }
  return [...new Set(identities)];
}

/** Warn on both cards, including reused script URLs and meta tags with different formatting. */
export function checkDuplicateAdCodes(networks: AdNetwork[]): AdCheck[] {
  const checks: AdCheck[] = [];
  for (const kind of ["ad", "verification"] as const) {
    for (let leftIndex = 0; leftIndex < networks.length; leftIndex += 1) {
      const left = networks[leftIndex];
      if (!left) continue;
      const leftIdentities = duplicateCodeIdentities(kind === "ad" ? left.snippet : left.verificationTag, kind);
      if (!leftIdentities.length) continue;
      for (let rightIndex = leftIndex + 1; rightIndex < networks.length; rightIndex += 1) {
        const right = networks[rightIndex];
        if (!right) continue;
        const rightIdentities = duplicateCodeIdentities(kind === "ad" ? right.snippet : right.verificationTag, kind);
        if (!leftIdentities.some((identity) => rightIdentities.includes(identity))) continue;
        const code = kind === "ad" ? "duplicate-ad-code" : "duplicate-verification-code";
        const detail = kind === "ad" ? "ad code or its script address" : "verification tag";
        for (const [network, other] of [[left, right], [right, left]] as const) {
          checks.push({
            level: "warning",
            code,
            network: network.name || network.id,
            networkId: network.id,
            message: `This ${detail} is also on ${other.name || other.id}. Review it and keep the code only where it belongs. You can still save after reviewing this warning.`,
          });
        }
      }
    }
  }
  return checks;
}

export function checkAdConfiguration(input: { networks: AdNetwork[]; verification: string; adsTxt: string; formats?: Record<string, AdFormat> }): AdCheck[] {
  const checks: AdCheck[] = checkDuplicateAdCodes(input.networks);
  const add = (level: AdCheck["level"], code: string, network: string, message: string, networkId?: string) => checks.push({ level, code, network, message, ...networkId ? { networkId } : {} });
  const lines = input.adsTxt.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));
  const seen = new Map<string, number>();
  const duplicateReported = new Set<string>();
  lines.forEach((line, index) => {
    const normalized = line.replace(/\s+/g, " ").toLowerCase();
    const first = seen.get(normalized);
    if (first !== undefined && !duplicateReported.has(normalized)) {
      duplicateReported.add(normalized);
      add("warning", "duplicate-ads-txt", "ads.txt", `Duplicate ads.txt entry on lines ${first} and ${index + 1}: ${line.slice(0, 160)}. Remove one copy.`);
    }
    seen.set(normalized, index + 1);
  });

  if (!input.networks.length) add("warning", "no-networks", "Ad networks", "No ad network is configured. Add a network or keep ads turned off intentionally.");
  for (const network of input.networks) {
    const name = network.name || network.id;
    if (!network.snippet) add("error", "missing-snippet", name, "No ad snippet is saved. Paste the network's script or ad code.");
    if (input.formats) {
      const format = input.formats[network.id] ?? "unknown";
      if (format === "unknown") {
        add("warning", "ad-format-unknown", name, "Could not identify this as Popunder, In-Page Push or Banner code. Check that the complete provider script is pasted.");
      } else {
        add("pass", "ad-format-detected", name, `Detected ${AD_FORMAT_LABELS[format]} script.`);
        const display = network.display ?? "background";
        const matches = display === "background" ? format === "popunder" : display === format;
        if (!matches) add("error", "ad-format-mismatch", name, `This is ${AD_FORMAT_LABELS[format]} code, but Ad display is set to ${display === "background" ? "Background / Popunder" : AD_FORMAT_LABELS[display]}. Choose the matching display option.`, network.id);
      }
    }
    if (!network.placements.length) add("warning", "no-placement", name, "No placement is selected, so this network will not run.");
    if (!network.verificationTag) {
      add(isAdsense(network) ? "error" : "warning", "missing-verification", name, "No verification tag is saved. Add the meta tag supplied by this network.");
    } else if (!input.verification.includes(network.verificationTag)) {
      add("error", "verification-not-installed", name, "The network's verification tag is not installed in the home page.");
    }

    const publisher = network.publisherId.replace(/^ca-/, "");
    const looksLikePublisher = isAdsense(network) || /^(?:ca-)?pub-/i.test(network.publisherId);
    if (looksLikePublisher && !/^pub-\d{10,20}$/.test(publisher)) {
      add("error", "invalid-publisher", name, "Publisher ID must look like pub-1234567890123456 (10–20 digits).");
      continue;
    }
    if (!publisher) continue;
    if (isAdsense(network)) {
      const client = `ca-${publisher}`;
      const metaIds = [...input.verification.matchAll(/google-adsense-account[^>]*content=["'](ca-pub-[^"']+)["']/gi)].map((match) => match[1]);
      if (!metaIds.includes(client)) add("error", "publisher-meta-mismatch", name, `The AdSense verification tag must contain ${client}.`);
      const snippetIds = [...network.snippet.matchAll(/ca-pub-\d+/gi)].map((match) => match[0]);
      if (snippetIds.some((id) => id.toLowerCase() !== client.toLowerCase())) add("error", "publisher-snippet-mismatch", name, `The ad snippet uses a different publisher ID. Change it to ${client}.`);
      const expected = `google.com, ${publisher}, DIRECT, f08c47fec0942fa0`.toLowerCase();
      if (!lines.some((line) => line.replace(/\s+/g, " ").toLowerCase() === expected)) add("error", "missing-ads-txt", name, `Add this ads.txt line: google.com, ${publisher}, DIRECT, f08c47fec0942fa0`);
    }
  }
  if (!checks.some((check) => check.level !== "pass")) add("pass", "configuration-valid", "Ad configuration", "Publisher IDs, ads.txt, verification tags, snippets and placements all look good.");
  return checks;
}
