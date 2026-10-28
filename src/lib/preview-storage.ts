export type PreviewStorageSnapshot = { localStorage: Record<string, string>; sessionStorage: Record<string, string> };
const snapshots = new Map<string, PreviewStorageSnapshot>();
const keyFor = (projectId: string) => `pellux-preview-data:${projectId}`;
export function readPreviewStorage(projectId: string): PreviewStorageSnapshot {
  if (typeof window !== "undefined") {
    try {
      const saved = window.sessionStorage.getItem(keyFor(projectId));
      if (saved) snapshots.set(projectId, JSON.parse(saved));
    } catch { /* Workspace memory still survives iframe reloads. */ }
  }
  return snapshots.get(projectId) ?? { localStorage: {}, sessionStorage: {} };
}
export function updatePreviewStorage(projectId: string, data: unknown): boolean {
  if (!data || typeof data !== "object") return false;
  const d = data as { type?: unknown; storage?: unknown; action?: unknown; key?: unknown; value?: unknown };
  if (d.type !== "pellux-preview-storage" || !["localStorage", "sessionStorage"].includes(String(d.storage))) return false;
  if (!["set", "remove", "clear"].includes(String(d.action))) return false;
  if (d.action !== "clear" && (typeof d.key !== "string" || d.key.length > 4096)) return false;
  if (d.action === "set" && typeof d.value !== "string") return false;
  const previous = readPreviewStorage(projectId);
  const storage = d.storage as keyof PreviewStorageSnapshot;
  const values = Object.assign(Object.create(null), previous[storage]) as Record<string, string>;
  if (d.action === "clear") Object.keys(values).forEach((key) => delete values[key]);
  else if (d.action === "remove") delete values[String(d.key)];
  else values[String(d.key)] = String(d.value);
  const next = { ...previous, [storage]: values };
  const serialized = JSON.stringify(next);
  if (serialized.length > 1_000_000) return false;
  snapshots.set(projectId, next);
  try { window.sessionStorage.setItem(keyFor(projectId), serialized); } catch { /* Memory-only fallback. */ }
  return true;
}