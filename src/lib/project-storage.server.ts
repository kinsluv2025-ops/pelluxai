// Project media storage: S3/R2 when Admin storage keys are saved, Lovable Cloud bucket otherwise.
import { AwsClient } from "aws4fetch";
import { resolveStoredKey } from "@/lib/ai/providers.server";

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const FALLBACK_BUCKET = "project-media";

export function safeKey(bucket: string, path: string) {
  const b = bucket.trim();
  const p = path.replace(/^\/+/, "").trim();
  if (!/^[a-z0-9][a-z0-9_-]{0,62}$/i.test(b)) return null;
  if (!p || p.length > 512 || p.split("/").some((s) => !s || s === "." || s === "..")) return null;
  if (!/^[\w\-./ ()@+=,]+$/.test(p)) return null;
  return `${b}/${p}`;
}

async function s3() {
  const [endpoint, bucket, accessKeyId, secretAccessKey] = await Promise.all([
    resolveStoredKey("storage_endpoint"),
    resolveStoredKey("storage_bucket"),
    resolveStoredKey("storage_access_key"),
    resolveStoredKey("storage_secret_key"),
  ]);
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return null;
  const base = `${endpoint.replace(/\/+$/, "")}/${encodeURIComponent(bucket)}`;
  return { base, client: new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region: "auto" }) };
}

const objUrl = (base: string, key: string) => `${base}/${key.split("/").map(encodeURIComponent).join("/")}`;

export async function putObject(projectId: string, key: string, body: ArrayBuffer, contentType: string) {
  const full = `${projectId}/${key}`;
  const c = await s3();
  if (c) {
    const r = await c.client.fetch(objUrl(c.base, full), { method: "PUT", body, headers: { "Content-Type": contentType } });
    if (!r.ok) throw new Error(`storage_put_${r.status}`);
    return;
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.storage.from(FALLBACK_BUCKET).upload(full, body, { contentType, upsert: true });
  if (error) throw new Error("storage_put_failed");
}

export async function getObject(projectId: string, key: string): Promise<Response | null> {
  const full = `${projectId}/${key}`;
  const c = await s3();
  if (c) {
    const r = await c.client.fetch(objUrl(c.base, full));
    return r.ok ? r : null;
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // Stream the bytes instead of handing out a reusable signed link, so access
  // ends as soon as the caller's account or session is removed.
  const { data } = await supabaseAdmin.storage.from(FALLBACK_BUCKET).download(full);
  return data ? new Response(data, { headers: { "Content-Type": data.type || "application/octet-stream" } }) : null;
}

export async function deleteObject(projectId: string, key: string) {
  const full = `${projectId}/${key}`;
  const c = await s3();
  if (c) {
    await c.client.fetch(objUrl(c.base, full), { method: "DELETE" });
    return;
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await supabaseAdmin.storage.from(FALLBACK_BUCKET).remove([full]);
}
