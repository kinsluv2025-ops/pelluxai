import {
  adSaveBlocker,
  changedAdNetworkIds,
  checkAdConfiguration,
  combineVerificationTags,
  detectAdFormat,
  extractAdScriptUrls,
  normalizeAdNetworks,
  type AdCheck,
  type AdFormat,
  type AdNetwork,
} from "./vibesave-ads";

const MAX_URLS_PER_NETWORK = 4;
const MAX_SCRIPT_BYTES = 262_144;

type DnsAnswer = { Status?: number; Answer?: { type: number; data: string }[] };

async function dnsAddresses(host: string, type: "A" | "AAAA"): Promise<string[] | null> {
  try {
    const response = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(host)}&type=${type}`, {
      headers: { accept: "application/dns-json" },
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return null;
    const result = await response.json() as DnsAnswer;
    if (result.Status === 3) return [];
    if (result.Status !== 0) return null;
    const wanted = type === "A" ? 1 : 28;
    return (result.Answer ?? []).filter((answer) => answer.type === wanted).map((answer) => answer.data.replace(/\.$/, ""));
  } catch {
    return null;
  }
}

function publicIpv4(address: string): boolean {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [first = 0, second = 0] = parts;
  return first > 0 && first < 224 && ![10, 127].includes(first)
    && !(first === 100 && second >= 64 && second <= 127)
    && !(first === 169 && second === 254)
    && !(first === 172 && second >= 16 && second <= 31)
    && !(first === 192 && second === 168)
    && !(first === 198 && [18, 19].includes(second));
}

async function publicDestination(raw: string): Promise<{ url?: URL; error?: string; unavailable?: boolean }> {
  let url: URL;
  try { url = new URL(raw); } catch { return { error: "The script address is not a valid URL." }; }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return { error: "Ad scripts must use plain HTTPS without credentials or a custom port." };
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal") || !host.includes(".")) return { error: "Ad scripts must use a public HTTPS hostname." };
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return publicIpv4(host) ? { url } : { error: "Private or local script addresses are not allowed." };
  const [v4, v6] = await Promise.all([dnsAddresses(host, "A"), dnsAddresses(host, "AAAA")]);
  if (v4 === null && v6 === null) return { unavailable: true, error: "Public DNS could not be checked. Try the check again." };
  const addresses = [...v4 ?? [], ...v6 ?? []];
  if (!addresses.length) return { error: "The script hostname has no public DNS address." };
  const safe = (v4 ?? []).every(publicIpv4) && (v6 ?? []).every((address) => /^[23][0-9a-f]{3}:/i.test(address));
  return safe ? { url } : { error: "The script hostname points to a private or local address." };
}

async function boundedText(response: Response): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    while (bytes < MAX_SCRIPT_BYTES) {
      const chunk = await reader.read();
      if (chunk.done) break;
      const part = chunk.value.subarray(0, MAX_SCRIPT_BYTES - bytes);
      bytes += part.length;
      text += decoder.decode(part, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return text;
}

function refererFor(pageUrl: unknown): string | undefined {
  try {
    const url = new URL(String(pageUrl ?? ""));
    return url.protocol === "https:" && !url.username && !url.password ? url.origin + "/" : undefined;
  } catch { return undefined; }
}

async function probe(raw: string, pageUrl: unknown): Promise<{ check: Omit<AdCheck, "network">; body: string }> {
  let target = raw;
  let body = "";
  const referer = refererFor(pageUrl);
  for (let hop = 0; hop < 4; hop++) {
    const destination = await publicDestination(target);
    if (destination.error || !destination.url) return {
      body,
      check: { level: destination.unavailable ? "warning" : "error", code: destination.unavailable ? "ad-url-check-unavailable" : "ad-url-unreachable", message: destination.error ?? "Invalid script address." },
    };
    const url = destination.url;
    let response: Response;
    try {
      response = await fetch(url.href, {
        redirect: "manual",
        signal: AbortSignal.timeout(9000),
        headers: {
          accept: "application/javascript,text/javascript,*/*;q=0.8",
          "user-agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
          ...referer ? { referer } : {},
        },
      });
    } catch {
      return { body, check: { level: "error", code: "ad-url-unreachable", message: `Could not reach the ad script at ${url.hostname}. Check the URL and try again.` } };
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location || hop === 3) return { body, check: { level: "error", code: "ad-url-unreachable", message: `The ad script at ${url.hostname} returned an incomplete redirect chain.` } };
      target = new URL(location, url).href;
      continue;
    }
    // Ad providers often refuse automated checks (403/404) for code that works in a visitor's browser, so a refusal warns instead of blocking the save.
    if (!response.ok) return { body, check: { level: "warning", code: "ad-url-refused", message: `The ad script at ${url.hostname} answered our automated check with HTTP ${response.status}. Ad providers often refuse automated checks, so this can still work for visitors. Use “Check if live” on the card to confirm in your browser, or paste fresh code if it stays Failed.` } };
    body = await boundedText(response);
    if (/<!doctype\s+html|<html\b/i.test(body) && /text\/html/i.test(response.headers.get("content-type") ?? "")) {
      return { body, check: { level: "error", code: "ad-url-invalid-content", message: `The ad script at ${url.hostname} returned a web page instead of JavaScript.` } };
    }
    return { body, check: { level: "pass", code: "ad-url-reachable", message: `Ad script at ${url.hostname} is reachable (HTTP ${response.status}).` } };
  }
  return { body, check: { level: "error", code: "ad-url-unreachable", message: "The ad script redirect chain is too long." } };
}

type OnlineAdConfigurationInput = {
  networks: AdNetwork[];
  verification: string;
  adsTxt: string;
  pageUrl?: unknown;
  /** False keeps the check on the submitted text only: the server contacts no outside address. */
  online?: boolean | undefined;
};

const ONLINE_AD_CHECK_PROJECTS = new Set(["4cbbd551-5c10-459f-816c-90bfaa1ef40a"]);

/**
 * Fetching the script addresses inside pasted ad code makes this server contact outside sites, so it is
 * limited to VibeSave. Every other app's Admin gets the text-only checks and no outbound request.
 */
export function adOnlineChecksAllowed(projectId: string): boolean {
  return ONLINE_AD_CHECK_PROJECTS.has(projectId);
}

export async function checkAdConfigurationOnlineDetailed(input: OnlineAdConfigurationInput): Promise<{
  checks: AdCheck[];
  formats: Record<string, AdFormat>;
}> {
  const formats: Record<string, AdFormat> = {};
  if (input.online === false) {
    for (const network of input.networks) formats[network.id] = detectAdFormat(network.snippet);
    return { checks: checkAdConfiguration({ ...input, formats }), formats };
  }
  const urlChecks: AdCheck[] = [];
  let totalUrls = 0;
  await Promise.all(input.networks.map(async (network) => {
    const name = network.name || network.id;
    const urls = extractAdScriptUrls(network.snippet);
    totalUrls += urls.length;
    if (urls.length > MAX_URLS_PER_NETWORK) urlChecks.push({ level: "error", code: "ad-url-too-many", network: name, networkId: network.id, message: `Use no more than ${MAX_URLS_PER_NETWORK} literal script URLs per network.` });
    const bodies: string[] = [];
    for (const url of urls.slice(0, MAX_URLS_PER_NETWORK)) {
      const result = await probe(url, input.pageUrl);
      bodies.push(result.body);
      urlChecks.push({ ...result.check, network: name, networkId: network.id });
    }
    formats[network.id] = detectAdFormat(network.snippet, ...bodies);
  }));
  if (totalUrls > 24) urlChecks.push({ level: "error", code: "ad-url-too-many", network: "Ad networks", message: "Use no more than 24 literal script URLs across all ad networks." });
  const checks = [...checkAdConfiguration({ ...input, formats }), ...urlChecks];
  return {
    checks: urlChecks.some((check) => check.level !== "pass") ? checks.filter((check) => check.code !== "configuration-valid") : checks,
    formats,
  };
}

export async function checkAdConfigurationOnline(input: OnlineAdConfigurationInput): Promise<AdCheck[]> {
  return (await checkAdConfigurationOnlineDetailed(input)).checks;
}

/**
 * Decides whether an Admin ad save may go ahead: normalizes the submitted cards, runs the online checks
 * and lets only cards changed since the saved copy block. The caller writes nothing when `blocker` is set.
 */
export async function prepareAdNetworkSave(
  saved: AdNetwork[],
  input: { networks: unknown; verification: unknown; adsTxt: string; pageUrl?: unknown; online?: boolean | undefined },
): Promise<{ networks: AdNetwork[]; otherVerification: string; verification: string; checks: AdCheck[]; blocker: AdCheck | undefined }> {
  const networks = normalizeAdNetworks(input.networks);
  const otherVerification = String(input.verification ?? "");
  const verification = combineVerificationTags(otherVerification, networks);
  const checks = await checkAdConfigurationOnline({ networks, verification, adsTxt: input.adsTxt, pageUrl: input.pageUrl, online: input.online });
  return { networks, otherVerification, verification, checks, blocker: adSaveBlocker(checks, changedAdNetworkIds(saved, networks)) };
}
