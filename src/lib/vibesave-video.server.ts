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

// Only a fixed provider endpoint is fetched; user-supplied URLs never become server fetch targets.
export async function resolveXVideo(value: unknown, fetcher: typeof fetch = fetch) {
  const id = xVideoId(value);
  let response: Response;
  try {
    response = await fetcher(`https://api.fxtwitter.com/status/${id}`, { redirect: "manual", signal: AbortSignal.timeout(15_000), headers: { Accept: "application/json", "User-Agent": "PelluxVibeSave/1.0 (+https://pelluxai.com/p/vibesave)" } });
  } catch { throw new Error("The video lookup service is temporarily unavailable. Try again shortly."); }
  if (response.status === 404) throw new Error("This post is unavailable. Use a public post that contains a video.");
  if (!response.ok) throw new Error("The video lookup service is temporarily unavailable. Try again shortly.");
  const parsed = tweetSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success || parsed.data.code !== 200 || !parsed.data.tweet) throw new Error("This post is unavailable. Use a public post that contains a video.");
  const tweet = parsed.data.tweet;
  const media = (tweet.media?.videos ?? []).filter((v) => {
    try { return isSupportedXVideoUrl(new URL(v.url)); } catch { return false; }
  }).map((v) => v.url);
  if (!media.length) throw new Error("No downloadable video was found. Private posts and live streams are not supported.");
  return { id, text: tweet.text, title: tweet.text.slice(0, 100) || "X video", author: tweet.author.name, username: tweet.author.screen_name,
    avatar: tweet.author.avatar_url ?? "", timestamp: tweet.created_at ?? "", likes: tweet.likes ?? 0, retweets: tweet.retweets ?? 0, media };
}