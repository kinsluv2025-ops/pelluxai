import { deviceFrom, summarizeVisits, type VisitRow } from "./visits";

const BOT = /bot|crawl|spider|preview|curl|wget|headless/i;

/** One anonymous page-view row per published-page load; session = hash of ip+agent+day, never the raw IP. */
export async function recordPublishedVisit(db: any, request: Request, path: string) {
  const ua = request.headers.get("user-agent") || "";
  if (!ua || BOT.test(ua)) return;
  const ip = request.headers.get("cf-connecting-ip") || "";
  const day = new Date().toISOString().slice(0, 10);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${ip}|${ua}|${day}`));
  const session = [...new Uint8Array(digest)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
  const country = (request.headers.get("cf-ipcountry") || "").slice(0, 2).toUpperCase() || null;
  let referrer: string | null = null;
  try {
    const r = request.headers.get("referer");
    if (r) { const h = new URL(r).hostname; if (h !== new URL(request.url).hostname) referrer = h.slice(0, 120); }
  } catch { /* ignore bad referrer */ }
  await db.from("site_visits").insert({ session_id: session, path, country: country === "XX" ? null : country, device: deviceFrom(ua), referrer });
}

/** Summary of a published project's own page views, for that project's verified app owner only (caller checks). */
export async function publishedVisitSummary(db: any, projectId: string, days: number) {
  const span = Math.min(90, Math.max(1, Math.floor(days)));
  const { data: project, error: projectError } = await db.from("projects").select("published_slug").eq("id", projectId).maybeSingle();
  if (projectError) throw new Error("Visitor counts are temporarily unavailable.");
  if (!project?.published_slug) return { days: span, ...summarizeVisits([]) };
  const since = new Date(Date.now() - span * 86400000).toISOString();
  const rows: VisitRow[] = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await db.from("site_visits").select("session_id,path,country,device,referrer,created_at")
      .eq("path", `/p/${project.published_slug}`).gte("created_at", since).order("created_at").range(from, from + 999);
    if (error) throw new Error("Visitor counts are temporarily unavailable.");
    rows.push(...((data ?? []) as VisitRow[]));
    if (!data || data.length < 1000) break;
  }
  return { days: span, ...summarizeVisits(rows) };
}
