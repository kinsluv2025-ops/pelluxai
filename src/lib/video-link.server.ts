// Signed, expiring links for gateway videos so only the owner who listed them can play them.
const TTL_SECONDS = 6 * 60 * 60;

async function hmac(text: string): Promise<string> {
  const secret = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!secret) throw new Error("video_link_secret_missing");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(`video-link:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Adds a short-lived signature to /api/public/video/<job> links; other URLs pass through. */
export async function signVideoUrl(url: string | null): Promise<string | null> {
  const m = url?.match(/^\/api\/public\/video\/(video_[a-z0-9]+)(?:\?.*)?$/i);
  if (!m) return url;
  const exp = Math.floor(Date.now() / 1000) + TTL_SECONDS;
  return `/api/public/video/${m[1]}?exp=${exp}&sig=${await hmac(`${m[1]}.${exp}`)}`;
}

export async function verifyVideoSignature(jobId: string, exp: string | null, sig: string | null): Promise<boolean> {
  if (!exp || !sig || !/^\d{1,12}$/.test(exp) || Number(exp) < Date.now() / 1000) return false;
  const expected = await hmac(`${jobId}.${exp}`);
  return expected.length === sig.length && expected === sig;
}
