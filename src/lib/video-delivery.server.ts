type VideoDeliveryDependencies = {
  verify: (jobId: string, expiry: string | null, signature: string | null) => Promise<boolean>;
  isAvailable: (jobId: string) => Promise<boolean>;
  fetchContent: (jobId: string, request: Request) => Promise<Response>;
};

/** Follow media redirects internally, never forwarding provider credentials. */
export async function fetchVideoMedia(
  source: string,
  request: Request,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  let url = new URL(source);
  const range = request.headers.get("Range");
  for (let redirects = 0; redirects < 5; redirects++) {
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
        !url.hostname.includes(".") || url.hostname.includes(":") ||
        /^(?:localhost|.*\.(?:localhost|local|internal)|\d+\.\d+\.\d+\.\d+)$/.test(url.hostname)) {
      return new Response(null, { status: 404 });
    }
    const response = await fetcher(url, {
      redirect: "manual", signal: request.signal,
      headers: range ? { Range: range } : {},
    });
    const location = response.headers.get("Location");
    if (response.status < 300 || response.status >= 400 || !location) return response;
    await response.body?.cancel();
    url = new URL(location, url);
  }
  return new Response(null, { status: 502 });
}

/** A signed link is revocable: each playback must still have a saved video. */
export async function deliverVideo(
  request: Request,
  jobId: string,
  dependencies: VideoDeliveryDependencies,
): Promise<Response> {
  const noStore = { "Cache-Control": "private, no-store" };
  const notFound = () => new Response("Not found", { status: 404, headers: noStore });
  if (!/^(?:video_[a-z0-9]{10,}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(jobId)) return notFound();
  const query = new URL(request.url).searchParams;
  if (!(await dependencies.verify(jobId, query.get("exp"), query.get("sig")))) return notFound();
  try {
    if (!(await dependencies.isAvailable(jobId))) return notFound();
    const content = await dependencies.fetchContent(jobId, request);
    if (!content.ok) {
      await content.body?.cancel();
      return new Response("Video not available", {
        status: content.status === 404 ? 404 : content.status === 503 ? 503 : 502,
        headers: noStore,
      });
    }
    const headers = new Headers(noStore);
    for (const name of ["Content-Type", "Content-Length", "Content-Range", "Accept-Ranges"]) {
      const value = content.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(content.body, { status: content.status, headers });
  } catch {
    // Fail closed if checking the saved generation or upstream delivery fails.
    return new Response("Video unavailable", { status: 503, headers: noStore });
  }
}