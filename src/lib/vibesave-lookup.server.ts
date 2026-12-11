/** Runs one VibeSave video lookup and records its platform + outcome (no links, no visitor data). */
export type LookupResult = { status: number; body: unknown };

const X_LINK = /^https:\/\/(www\.|mobile\.)?(x|twitter)\.com\//i;

export function platformOf(url: unknown): string {
  const s = String(url ?? "").trim();
  if (X_LINK.test(s)) return "x";
  try {
    const h = new URL(s).hostname.toLowerCase().replace(/^(www\.|m\.|mobile\.|vm\.|vt\.)/, "");
    if (h === "tiktok.com") return "tiktok";
    if (h === "instagram.com") return "instagram";
    if (h === "youtube.com" || h === "youtu.be") return "youtube";
    if (h === "facebook.com" || h === "fb.watch") return "facebook";
  } catch { /* not a link */ }
  return "unknown";
}

export function outcomeOf(status: number): "success" | "failed" | "invalid" {
  return status < 300 ? "success" : status === 400 ? "invalid" : "failed";
}

async function resolve(url: unknown): Promise<LookupResult> {
  const msg = (e: unknown, d: string) => (e instanceof Error ? e.message : d);
  if (!X_LINK.test(String(url ?? "").trim())) {
    const social = await import("@/lib/vibesave-social.server");
    try { social.socialPlatform(url); } catch (e) { return { status: 400, body: { error: msg(e, "Paste a video link.") } }; }
    try { return { status: 200, body: await social.resolveSocialVideo(url) }; } catch (e) { return { status: 503, body: { error: msg(e, "Video lookup is unavailable.") } }; }
  }
  const { resolveXVideo, xVideoId } = await import("@/lib/vibesave-video.server");
  try { xVideoId(url); } catch (e) { return { status: 400, body: { error: msg(e, "Enter a public X video link.") } }; }
  try { return { status: 200, body: await resolveXVideo(url) }; } catch (e) { return { status: 503, body: { error: msg(e, "Video lookup is unavailable.") } }; }
}

export async function runVibesaveLookup(url: unknown, signedIn: boolean): Promise<LookupResult> {
  const result = await resolve(url);
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const err = (result.body as { error?: unknown })?.error;
    await (supabaseAdmin as any).from("vibesave_download_events").insert({
      platform: platformOf(url), outcome: outcomeOf(result.status), signed_in: signedIn,
      reason: typeof err === "string" ? err.slice(0, 160) : null,
    });
  } catch { /* analytics never blocks a download */ }
  return result;
}
