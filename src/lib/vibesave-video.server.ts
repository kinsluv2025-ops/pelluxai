import { z } from "zod";

const socialUrl = z.string().trim().max(2048).url();
const X_FASTLY_PATH = /^\/(?:amplify_video|ext_tw_video|tweet_video)\/.+\.mp4$/;
export function isSupportedXVideoUrl(url: URL) {
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash) return false;
  if (url.hostname === "video.twimg.com") return url.pathname.endsWith(".mp4");
  return url.hostname === "fred-x.global.ssl.fastly.net" && X_FASTLY_PATH.test(url.pathname);
}

export function xVideoId(value: unknown) {
  const parsed = socialUrl.safeParse(value);
  if (!parsed.success) throw new Error("Enter a valid public X or Twitter video link.");
  const url = new URL(parsed.data);
  if (url.protocol !== "https:" || url.username || url.password || url.port || !["x.com", "www.x.com", "twitter.com", "www.twitter.com"].includes(url.hostname)) {
    throw new Error("Use an HTTPS link from X or Twitter.");
  }
  const id = /^\/(?:[A-Za-z0-9_]+|i\/web)\/status\/(\d{1,25})(?:\/(?:video|photo)\/\d+)?\/?$/.exec(url.pathname)?.[1];
  if (!id) throw new Error("Paste the post link, including /status/ and its number.");
  return id;
}

const clip = z.object({ url: z.string().url(), content_type: z.string().optional(), bitrate: z.number().optional() });
const tweetSchema = z.object({
  code: z.number(),
  tweet: z.object({
    id: z.string(), text: z.string(), created_at: z.string().optional(), likes: z.number().optional(), retweets: z.number().optional(),
    author: z.object({ name: z.string(), screen_name: z.string(), avatar_url: z.string().optional() }),
    media: z.object({ videos: z.array(clip).optional() }).optional(),
  }).nullable().optional(),
});

// FixTweet answers with a flat object; a post it cannot read comes back as HTML, so a failed parse means "no answer".
const vxSchema = z.object({
  tweetID: z.string().optional(),
  text: z.string().default(""),
  user_name: z.string().default("X"),
  user_screen_name: z.string().default("x"),
  user_profile_image_url: z.string().optional(),
  date: z.string().optional(),
  likes: z.number().optional(),
  retweets: z.number().optional(),
  mediaURLs: z.array(z.string()).default([]),
});

export type XVideo = { id: string; text: string; title: string; author: string; username: string; avatar: string; timestamp: string; likes: number; retweets: number; media: string[] };

const POST_UNAVAILABLE = "This post is unavailable. Use a public post that contains a video.";
const NO_VIDEO = "No downloadable video was found. Private posts and live streams are not supported.";
const SERVICE_DOWN = "The video lookup service is temporarily unavailable. Try again shortly.";

type ProviderOut =
  | { ok: true; video: XVideo }
  | { ok: false; kind: "unavailable" | "no-video" | "down"; detail: string };

const UA = "PelluxVibeSave/1.0 (+https://pelluxai.com/p/vibesave)";

function causeOf(e: unknown): string {
  const name = (e as { name?: unknown })?.name;
  if (typeof name === "string" && /timeout|abort/i.test(name)) return "timeout";
  if (e instanceof Error) return (e.message || e.name).slice(0, 60);
  return "unknown error";
}

function mediaOnly(urls: string[]) {
  return urls.filter((u) => { try { return isSupportedXVideoUrl(new URL(u)); } catch { return false; } });
}

function withDetail(message: string, detail: string) {
  const error = new Error(message) as Error & { detail?: string };
  error.detail = detail.slice(0, 160);
  return error;
}

/** The technical reason a lookup failed, for owner-only analytics; never shown to visitors. */
export function xLookupDetail(error: unknown): string | undefined {
  const detail = (error as { detail?: unknown })?.detail;
  return typeof detail === "string" && detail ? detail : undefined;
}

async function fromFixTweet(id: string, fetcher: typeof fetch): Promise<ProviderOut> {
  let response: Response;
  try {
    response = await fetcher(`https://api.fxtwitter.com/status/${id}`, { redirect: "manual", signal: AbortSignal.timeout(15_000), headers: { Accept: "application/json", "User-Agent": UA } });
  } catch (e) { return { ok: false, kind: "down", detail: `fxtwitter: ${causeOf(e)}` }; }
  if (response.status === 404) return { ok: false, kind: "unavailable", detail: "fxtwitter: HTTP 404" };
  if (!response.ok) return { ok: false, kind: "down", detail: `fxtwitter: HTTP ${response.status}` };
  const parsed = tweetSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) return { ok: false, kind: "down", detail: "fxtwitter: unreadable response" };
  if (parsed.data.code === 404) return { ok: false, kind: "unavailable", detail: "fxtwitter: code 404" };
  if (parsed.data.code !== 200 || !parsed.data.tweet) return { ok: false, kind: "down", detail: `fxtwitter: code ${parsed.data.code}` };
  const tweet = parsed.data.tweet;
  const media = mediaOnly((tweet.media?.videos ?? []).map((v) => v.url));
  if (!media.length) return { ok: false, kind: "no-video", detail: "fxtwitter: no supported video clip" };
  return { ok: true, video: { id, text: tweet.text, title: tweet.text.slice(0, 100) || "X video", author: tweet.author.name, username: tweet.author.screen_name,
    avatar: tweet.author.avatar_url ?? "", timestamp: tweet.created_at ?? "", likes: tweet.likes ?? 0, retweets: tweet.retweets ?? 0, media } };
}

async function fromFixVx(id: string, fetcher: typeof fetch): Promise<ProviderOut> {
  let response: Response;
  try {
    response = await fetcher(`https://api.vxtwitter.com/i/status/${id}`, { redirect: "manual", signal: AbortSignal.timeout(15_000), headers: { Accept: "application/json", "User-Agent": UA } });
  } catch (e) { return { ok: false, kind: "down", detail: `vxtwitter: ${causeOf(e)}` }; }
  if (response.status === 404) return { ok: false, kind: "unavailable", detail: "vxtwitter: HTTP 404" };
  if (!response.ok) return { ok: false, kind: "down", detail: `vxtwitter: HTTP ${response.status}` };
  const parsed = vxSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) return { ok: false, kind: "unavailable", detail: "vxtwitter: post not found" };
  const media = mediaOnly(parsed.data.mediaURLs);
  if (!media.length) return { ok: false, kind: "no-video", detail: "vxtwitter: no supported video clip" };
  return { ok: true, video: { id, text: parsed.data.text, title: parsed.data.text.slice(0, 100) || "X video", author: parsed.data.user_name, username: parsed.data.user_screen_name,
    avatar: parsed.data.user_profile_image_url ?? "", timestamp: parsed.data.date ?? "", likes: parsed.data.likes ?? 0, retweets: parsed.data.retweets ?? 0, media } };
}

// Only fixed provider endpoints are fetched, in order; the visitor's link never becomes a server fetch target.
export async function resolveXVideo(value: unknown, fetcher: typeof fetch = fetch) {
  const id = xVideoId(value);
  const outcomes: ProviderOut[] = [];
  for (const provider of [fromFixTweet, fromFixVx]) {
    const out = await provider(id, fetcher);
    if (out.ok) return out.video;
    outcomes.push(out);
  }
  const failures = outcomes.filter((o): o is Extract<ProviderOut, { ok: false }> => !o.ok);
  const detail = failures.map((o) => o.detail).join("; ");
  if (failures.some((o) => o.kind === "no-video")) throw withDetail(NO_VIDEO, detail);
  if (failures.some((o) => o.kind === "unavailable")) throw withDetail(POST_UNAVAILABLE, detail);
  throw withDetail(SERVICE_DOWN, detail);
}
