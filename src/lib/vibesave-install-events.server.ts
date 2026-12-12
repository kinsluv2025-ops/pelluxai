/** Anonymous VibeSave install analytics: event type + browser guide name only, never visitor details. */
export const INSTALL_EVENTS = ["click", "instructions", "installed"] as const;
export type InstallEvent = (typeof INSTALL_EVENTS)[number];

export function cleanInstallEvent(input: Record<string, unknown>): { event: InstallEvent; guide: string | null } | null {
  const event = input["event"];
  if (typeof event !== "string" || !(INSTALL_EVENTS as readonly string[]).includes(event)) return null;
  const g = typeof input["guide"] === "string" ? input["guide"].replace(/[^\w ()/,.+-]/g, "").trim().slice(0, 60) : "";
  return { event: event as InstallEvent, guide: g || null };
}

export function summarizeInstallEvents(rows: Array<{ event: string; guide: string | null }>) {
  const totals = { click: 0, instructions: 0, installed: 0 };
  const guides = new Map<string, number>();
  for (const r of rows) {
    if (r.event in totals) totals[r.event as InstallEvent]++;
    if (r.event === "instructions") { const k = r.guide || "Unknown"; guides.set(k, (guides.get(k) ?? 0) + 1); }
  }
  return { ...totals, rate: totals.click ? Math.round((totals.installed / totals.click) * 100) : 0, guides: [...guides.entries()].sort((a, b) => b[1] - a[1]).map(([guide, count]) => ({ guide, count })) };
}

export async function installStats(db: any, days: number) {
  const since = new Date(Date.now() - Math.min(365, Math.max(1, days)) * 86400000).toISOString();
  const rows: Array<{ event: string; guide: string | null }> = [];
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await db.from("vibesave_install_events").select("event, guide").gte("created_at", since).range(from, from + 999);
    if (error) throw new Error("Install stats are temporarily unavailable.");
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return summarizeInstallEvents(rows);
}
