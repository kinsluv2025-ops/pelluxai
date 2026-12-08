export type VisitRow = { session_id: string; path: string; country: string | null; device: string | null; referrer: string | null; created_at: string };

export function deviceFrom(ua: string): "mobile" | "tablet" | "desktop" {
  if (/ipad|tablet/i.test(ua)) return "tablet";
  if (/mobi|android|iphone/i.test(ua)) return "mobile";
  return "desktop";
}

function top(map: Map<string, number>, n = 10) {
  return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([label, value]) => ({ label, value }));
}

/** Visits = distinct sessions; page views = rows. Countries/devices/sources count visits. */
export function summarizeVisits(rows: VisitRow[]) {
  const sessions = new Map<string, VisitRow>();
  const pages = new Map<string, number>();
  const days = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!sessions.has(r.session_id)) sessions.set(r.session_id, r);
    pages.set(r.path, (pages.get(r.path) ?? 0) + 1);
    const d = r.created_at.slice(0, 10);
    if (!days.has(d)) days.set(d, new Set());
    days.get(d)?.add(r.session_id);
  }
  const countries = new Map<string, number>();
  const devices = new Map<string, number>();
  const sources = new Map<string, number>();
  for (const s of sessions.values()) {
    const c = s.country || "Unknown";
    countries.set(c, (countries.get(c) ?? 0) + 1);
    const dv = s.device || "unknown";
    devices.set(dv, (devices.get(dv) ?? 0) + 1);
    const src = s.referrer || "Direct";
    sources.set(src, (sources.get(src) ?? 0) + 1);
  }
  return {
    visits: sessions.size,
    pageViews: rows.length,
    countries: top(countries, 20),
    devices: top(devices),
    sources: top(sources),
    pages: top(pages),
    daily: [...days.entries()].sort().map(([date, s]) => ({ date, visits: s.size })),
  };
}
