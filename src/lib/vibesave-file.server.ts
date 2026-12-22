import { z } from "zod";
import { isSupportedXVideoUrl } from "./vibesave-video.server";

const input = z.object({ url: z.string().max(2048).url(), id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/) });
// Only provider-controlled video addresses, never an arbitrary URL proxy.
export function supportedSocialAttachment(url: URL) {
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash) return false;
  if (url.hostname === "cdn.instasave.website") return url.pathname === "/" && /^[A-Za-z0-9._-]{1,1800}$/.test(url.searchParams.get("token") ?? "") && [...url.searchParams.keys()].every(k => k === "token");
  return ["tiktokcdn.com", "tiktokcdn-us.com", "cdninstagram.com", "fbcdn.net"].some(host => url.hostname === host || url.hostname.endsWith("." + host)) && /\.mp4$/i.test(url.pathname);
}
function allowed(value: string, initial?: URL) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.hash) return false;
  if (supportedSocialAttachment(initial ?? url)) return supportedSocialAttachment(url) && (!initial || url.hostname === initial.hostname);
  if (!initial || isSupportedXVideoUrl(initial)) {
    if (isSupportedXVideoUrl(url) && (!initial || url.hostname === initial.hostname)) return true;
    if (initial) return false;
  }
  const path = /^\/download\/([A-Za-z0-9_-]{1,4096})\/(\d{1,25})\.mp4$/;
  const match = path.exec((initial ?? url).pathname);
  if (!match || (initial ?? url).hostname !== "tikmate.app" || (initial ?? url).port) return false;
  if (!initial) return url.search === "";
  return url.search === "" && ((url.hostname === "tikmate.app" && !url.port && url.pathname === initial.pathname)
    || (url.hostname === "wrath.nowmvideo.com" && url.port === "8443" && url.pathname === `/download/${match[1]}/${match[2]}.bin`));
}

// Public provider video media only; redirects cannot switch providers or reach private hosts.
export async function handleVibeSaveFile(request: Request, fetcher: typeof fetch = fetch) {
  const params = new URL(request.url).searchParams;
  const parsed = input.safeParse({ url: params.get("url"), id: params.get("id") });
  const headers = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (!parsed.success || !allowed(parsed.data.url)) return new Response("Invalid video link", { status: 400, headers });
  try {
    let target = parsed.data.url;
    const initial = new URL(target);
    for (let hop = 0; hop < 3; hop++) {
      const upstream = await fetcher(target, { redirect: "manual", signal: AbortSignal.timeout(60_000), headers: { Accept: "video/mp4" } });
      if ([301, 302, 303, 307, 308].includes(upstream.status)) {
        const location = upstream.headers.get("location");
        await upstream.body?.cancel();
        if (!location) break;
        const next = new URL(location, target).href;
        if (!allowed(next, initial)) break;
        target = next;
        continue;
      }
      const type = upstream.headers.get("content-type")?.split(";")[0];
      if (!upstream.ok || !upstream.body || !["video/mp4", "application/octet-stream"].includes(type ?? "")) {
        await upstream.body?.cancel();
        break;
      }
      // Deliver a document attachment, not an inline movie, for Safari's native file controls.
      return new Response(upstream.body, { headers: { ...headers, "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="vibesave-${parsed.data.id}.mp4"` } });
    }
  } catch { /* Return a handled failure without provider details. */ }
  return new Response("The video is unavailable. Look up the post again.", { status: 503, headers });
}