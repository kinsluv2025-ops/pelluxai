import { z } from "zod";

const input = z.object({ url: z.string().max(2048).url(), id: z.string().regex(/^\d{1,25}$/) });
function allowed(value: string) {
  const url = new URL(value);
  return url.protocol === "https:" && url.hostname === "video.twimg.com" && !url.username && !url.password && !url.port && url.pathname.endsWith(".mp4");
}

// Public X media only: this is not a general URL proxy or a private-file endpoint.
export async function handleVibeSaveFile(request: Request, fetcher: typeof fetch = fetch) {
  const params = new URL(request.url).searchParams;
  const parsed = input.safeParse({ url: params.get("url"), id: params.get("id") });
  const headers = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (!parsed.success || !allowed(parsed.data.url)) return new Response("Invalid X video link", { status: 400, headers });
  try {
    let target = parsed.data.url;
    for (let hop = 0; hop < 3; hop++) {
      const upstream = await fetcher(target, { redirect: "manual", signal: AbortSignal.timeout(60_000), headers: { Accept: "video/mp4" } });
      if ([301, 302, 303, 307, 308].includes(upstream.status)) {
        const location = upstream.headers.get("location");
        await upstream.body?.cancel();
        if (!location) break;
        const next = new URL(location, target).href;
        if (!allowed(next)) break;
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