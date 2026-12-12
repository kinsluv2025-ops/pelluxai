import { z } from "zod";

// Keyless lookups for non-X platforms. Only fixed provider endpoints are fetched;
// the visitor's link is sent as data, never used as a server fetch target.
export type Platform = "tiktok" | "instagram" | "facebook";
const HOSTS: Record<Platform, string[]> = {
  tiktok: ["tiktok.com"],
  instagram: ["instagram.com"],
  facebook: ["facebook.com", "fb.watch"],
};
const NAMES: Record<Platform, string> = { tiktok: "TikTok", instagram: "Instagram", facebook: "Facebook" };

export function socialPlatform(value: unknown): { platform: Platform; url: string } {
  const parsed = z.string().trim().max(2048).url().safeParse(value);
  if (!parsed.success) throw new Error("Paste a full video link that starts with https://");
  const url = new URL(parsed.data);
  if (url.protocol !== "https:" || url.username || url.password || url.port) throw new Error("Use an HTTPS video link.");
  const host = url.hostname.toLowerCase();
  for (const p of Object.keys(HOSTS) as Platform[]) {
    if (HOSTS[p].some((h) => host === h || host.endsWith("." + h))) return { platform: p, url: url.toString() };
  }
  throw new Error("Paste a link from X, TikTok, Instagram or Facebook.");
}

function safeMedia(u: unknown) {
  if (typeof u !== "string") return null;
  try { const x = new URL(u); return x.protocol === "https:" && !x.username && !x.password ? x.toString() : null; } catch { return null; }
}
// Some lookup services reject requests without a browser identity when called from the edge.
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
function idFor(url: string) {
  let h = 5381; for (const c of url) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0; return h.toString(36);
}

// Phone share links (vm./vt.tiktok.com) redirect to the full video page; follow up to 3 hops, TikTok hosts only.
export async function expandTikTok(url: string, fetcher: typeof fetch = fetch) {
  let cur = url;
  for (let i = 0; i < 3; i++) {
    const h = new URL(cur).hostname.toLowerCase();
    if (!/^(vm|vt)\.tiktok\.com$/.test(h) && !/\/t\//.test(new URL(cur).pathname)) return cur;
    const r = await fetcher(cur, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(10_000), headers: { "User-Agent": UA } }).catch(() => null);
    const loc = r?.headers.get("location");
    if (!loc) return cur;
    const next = new URL(loc, cur);
    if (next.protocol !== "https:" || !(next.hostname === "tiktok.com" || next.hostname.endsWith(".tiktok.com"))) return cur;
    cur = next.toString();
  }
  return cur;
}

async function tiktokLookup(url: string, fetcher: typeof fetch, post: boolean) {
  const headers: Record<string, string> = { Accept: "application/json", "User-Agent": UA };
  const init: RequestInit = post
    ? { method: "POST", headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ url, hd: "1" }).toString() }
    : { headers };
  const endpoint = post ? "https://www.tikwm.com/api/" : "https://www.tikwm.com/api/?hd=1&url=" + encodeURIComponent(url);
  const res = await fetcher(endpoint, { ...init, redirect: "manual", signal: AbortSignal.timeout(20_000) });
  const j: any = await res.json().catch(() => null);
  return j?.code === 0 ? j.data : null;
}

async function tiktok(original: string, fetcher: typeof fetch) {
  // Independent resolver first; failures fall through to Tikwm, then Cobalt.
  try {
    const r = await fetcher("https://api.tikmate.app/api/lookup", {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(12_000),
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded", "User-Agent": UA },
      body: new URLSearchParams({ url: original }).toString(),
    });
    const j: any = r.ok ? await r.json().catch(() => null) : null;
    if (j?.success !== false && typeof j?.token === "string" && /^[A-Za-z0-9_-]{1,4096}$/.test(j.token) && /^\d{1,30}$/.test(String(j?.id ?? ""))) {
      return { id: String(j.id), text: "TikTok video", title: "TikTok video",
        author: String(j.author_name ?? "TikTok"), username: String(j.author_id ?? "tiktok"), avatar: safeMedia(j.avatar) ?? "",
        timestamp: "", likes: Number(j.like_count) || 0, retweets: Number(j.share_count) || 0,
        media: [`https://tikmate.app/download/${encodeURIComponent(j.token)}/${j.id}.mp4`] };
    }
  } catch { /* Independent resolver unavailable; retain existing backups. */ }
  const url = await expandTikTok(original, fetcher);
  // Try the full link, then the original share link, then the form-post variant.
  const attempts: [string, boolean][] = [[url, false], ...(url !== original ? [[original, false] as [string, boolean]] : []), [original, true]];
  let d: any = null;
  for (const [u, post] of attempts) {
    d = await tiktokLookup(u, fetcher, post).catch(() => null);
    if (d && (safeMedia(d.hdplay) || safeMedia(d.play))) break;
  }
  const media = [safeMedia(d?.hdplay), safeMedia(d?.play)].filter(Boolean) as string[];
  if (!d || !media.length) throw new Error("No downloadable TikTok video was found. Use a public video link.");
  return { id: String(d.id ?? idFor(url)), text: String(d.title ?? ""), title: String(d.title ?? "").slice(0, 100) || "TikTok video",
    author: String(d.author?.nickname ?? "TikTok"), username: String(d.author?.unique_id ?? "tiktok"), avatar: safeMedia(d.author?.avatar) ?? "",
    timestamp: "", likes: Number(d.digg_count) || 0, retweets: Number(d.share_count) || 0, media: [media[0]!] };
}

async function cobalt(platform: Platform, url: string, fetcher: typeof fetch) {
  const res = await fetcher("https://dwnld.nichind.dev/", { method: "POST", redirect: "manual", signal: AbortSignal.timeout(30_000),
    headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": UA }, body: JSON.stringify({ url, videoQuality: "720" }) });
  const j: any = await res.json().catch(() => null);
  let media: string | null = null;
  if (["redirect", "tunnel", "stream"].includes(j?.status)) media = safeMedia(j.url);
  else if (j?.status === "picker") media = safeMedia((j.picker ?? []).find((p: any) => p?.type === "video")?.url ?? j.picker?.[0]?.url);
  const name = NAMES[platform];
  if (!media) throw new Error(`This ${name} video isn't available to download right now. Use a public video, or try again later.`);
  return { id: idFor(url), text: `${name} video`, title: `${name} video`, author: name, username: platform, avatar: "", timestamp: "", likes: 0, retweets: 0, media: [media] };
}

async function facebook(url: string, fetcher: typeof fetch) {
  const opts = (body: unknown) => ({ method: "POST", redirect: "manual" as const, signal: AbortSignal.timeout(25_000),
    headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify(body) });
  let media: string | null = null, title = "";
  try {
    const r = await fetcher("https://fdown.isuru.eu.org/download", opts({ url, quality: "best" }));
    const j: any = await r.json().catch(() => null);
    media = safeMedia(j?.download_url); title = String(j?.video_info?.title ?? "");
  } catch { /* try next */ }
  if (!media) {
    try {
      const r = await fetcher("https://fbdownloader.followeus.com/api/download", opts({ url }));
      const j: any = await r.json().catch(() => null);
      media = safeMedia(j?.download_url ?? j?.url); title ||= String(j?.title ?? "");
    } catch { /* fall through */ }
  }
  if (!media) throw new Error("This Facebook video isn't available to download right now. Use a public video, or try again later.");
  return { id: idFor(url), text: title || "Facebook video", title: title.slice(0, 100) || "Facebook video", author: "Facebook", username: "facebook", avatar: "", timestamp: "", likes: 0, retweets: 0, media: [media] };
}

// InstaSave now answers with an escaped HTML snippet; take only its fixed-CDN video link.
export function instasaveLink(raw: string) {
  const text = raw.replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  for (const m of text.matchAll(/href="(https:\/\/cdn\.instasave\.website\/\?token=[A-Za-z0-9._-]+)"/g)) {
    try {
      const payload = JSON.parse(atob(((m[1] ?? "").split("token=")[1]?.split(".")[1] ?? "").replace(/-/g, "+").replace(/_/g, "/")));
      if (/\.mp4$/i.test(String(payload?.filename ?? ""))) return m[1];
    } catch { /* skip */ }
  }
  return null;
}

async function instagram(url: string, fetcher: typeof fetch) {
  // Keyless Instagram services tried in order before the shared fallback.
  const tries: [string, RequestInit][] = [
    ["https://api.instasave.website/media?url=" + encodeURIComponent(url), { headers: { Accept: "application/json" } }],
    ["https://instagram-downloader.vercel.app/api/video?postUrl=" + encodeURIComponent(url), { headers: { Accept: "application/json" } }],
  ];
  for (const [endpoint, init] of tries) {
    try {
      const r = await fetcher(endpoint, { ...init, redirect: "manual", signal: AbortSignal.timeout(20_000) });
      const raw = await r.text().catch(() => "");
      let j: any = null; try { j = JSON.parse(raw); } catch { /* HTML/JS payload */ }
      const media = safeMedia(j?.data?.videoUrl ?? j?.videoUrl ?? j?.url ?? j?.media?.[0]?.url ?? j?.data?.[0]?.url) ?? instasaveLink(raw);
      if (media) return { id: idFor(url), text: "Instagram video", title: "Instagram video", author: "Instagram", username: "instagram", avatar: "", timestamp: "", likes: 0, retweets: 0, media: [media] };
    } catch { /* next */ }
  }
  throw new Error("This Instagram video isn't available to download right now. Use a public video, or try again later.");
}

export async function resolveSocialVideo(value: unknown, fetcher: typeof fetch = fetch) {
  const { platform, url } = socialPlatform(value);
  try {
    const out = platform === "tiktok" ? await tiktok(url, fetcher).catch(() => cobalt(platform, url, fetcher))
      : platform === "facebook" ? await facebook(url, fetcher).catch(() => cobalt(platform, url, fetcher))
      : await instagram(url, fetcher).catch(() => cobalt(platform, url, fetcher));
    return { ...out, platform, sourceUrl: url };
  } catch (error) {
    if (error instanceof Error && /isn.t available|No downloadable/.test(error.message)) throw error;
    throw new Error(`The ${NAMES[platform]} download service is busy. Try again shortly.`);
  }
}
