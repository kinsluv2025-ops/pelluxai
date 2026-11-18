// Data-free "doorbell" broadcasts for apps hosted on Pellux: subscribers learn that a table changed
// and re-fetch through app-data, which still applies the read rules. No row data is ever broadcast.
export function appTopic(projectId: string, table: string) {
  return `app:${projectId}:${table}`;
}

export async function broadcastAppChange(projectId: string, table: string, op: string) {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !key) return;
  try {
    await fetch(`${url.replace(/\/$/, "")}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { apikey: key, ...(key.startsWith("sb_") ? {} : { Authorization: `Bearer ${key}` }), "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ topic: appTopic(projectId, table), event: "change", payload: { table, op, at: Date.now() }, private: false }] }),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    // Live updates are best-effort; the write itself already succeeded.
  }
}
