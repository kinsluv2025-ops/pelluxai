import { APK_PROJECT, APK_MAX_BYTES, validateApk } from "./vibesave-apk";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Content-Type" };
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { ...CORS, "Cache-Control": "no-store" } });
const setting = { project_id: APK_PROJECT, name: "vibesave_apk" };

export async function handleApk(request: Request, projectId: string) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (projectId !== APK_PROJECT) return json({ error: "Not found." }, 404);
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const storage = await import("./project-storage.server");
  if (request.method !== "GET") {
    const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { getSessionUser } = await import("./project-auth.server");
    const user = token ? await getSessionUser(projectId, token).catch(() => null) : null;
    if (!user) return json({ error: "Sign in first." }, 401);
    const { checkAppAdmin } = await import("./app-admin.server");
    if (!await checkAppAdmin(db, projectId, user.id)) return json({ error: "Only the app owner can manage APK files." }, 403);
  }
  try {
    const { data, error: readError } = await db.from("project_secrets").select("value").match(setting).maybeSingle();
    if (readError) throw readError;
    const saved = data ? JSON.parse(data.value) as { key: string; size: number; updatedAt: string } : null;
    if (request.method === "GET") {
      if (new URL(request.url).searchParams.has("info")) return json({ available: Boolean(saved), size: saved?.size ?? 0, updatedAt: saved?.updatedAt ?? null });
      if (!saved) return json({ error: "No APK has been uploaded yet." }, 404);
      const file = await storage.getObject(projectId, saved.key);
      if (!file?.ok) return json({ error: "The APK is unavailable. Please try again later." }, 404);
      return new Response(file.body, { headers: { ...CORS, "Content-Type": "application/vnd.android.package-archive", "Content-Disposition": 'attachment; filename="VibeSave.apk"', "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
    }
    if (request.method === "DELETE") {
      const { error } = await db.from("project_secrets").delete().match(setting);
      if (error) throw error;
      if (saved) await storage.deleteObject(projectId, saved.key);
      return json({ ok: true, available: false });
    }
    if (Number(request.headers.get("Content-Length") ?? 0) > APK_MAX_BYTES + 64 * 1024) return json({ error: "Choose an APK under 50 MB." }, 413);
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return json({ error: "Choose an APK file." }, 400);
    if (file.size <= 0 || file.size > APK_MAX_BYTES || !/\.apk$/i.test(file.name)) return json({ error: "Choose an Android .apk file under 50 MB." }, 400);
    const bytes = await file.arrayBuffer();
    const { default: JSZip } = await import("jszip");
    let entries: string[];
    try { entries = Object.keys((await JSZip.loadAsync(bytes)).files); }
    catch { return json({ error: "This file is not an Android APK." }, 400); }
    try { validateApk(file.name, file.size, entries); }
    catch (error) { return json({ error: error instanceof Error ? error.message : "Invalid APK." }, 400); }
    const key = `apk/${crypto.randomUUID()}.apk`;
    await storage.putObject(projectId, key, bytes, "application/vnd.android.package-archive");
    const updatedAt = new Date().toISOString();
    const { error } = await db.from("project_secrets").upsert({ ...setting, value: JSON.stringify({ key, size: file.size, updatedAt }), updated_at: updatedAt }, { onConflict: "project_id,name" });
    if (error) { await storage.deleteObject(projectId, key); throw error; }
    if (saved) await storage.deleteObject(projectId, saved.key).catch(() => {});
    return json({ ok: true, available: true, size: file.size, updatedAt });
  } catch { return json({ error: "Could not manage the APK right now. Please try again." }, 503); }
}