const ALLOWED_TYPES = new Set([
  "image/png", "image/jpeg", "image/gif", "image/webp", "image/avif",
  "video/mp4", "video/webm", "audio/mpeg", "audio/wav", "audio/ogg", "audio/webm",
  "application/pdf", "text/plain", "text/csv", "application/json", "application/zip", "application/octet-stream",
]);
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

// Project media files. Only the "public" bucket is world-readable; other reads, uploads and deletes need a
// PelluxAuth session for that project, and members may only touch files under their own account folder.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, x-upsert",
};
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: CORS });

async function caller(projectId: string, request: Request) {
  const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { getSessionUser } = await import("@/lib/project-auth.server");
  const acct: any = await getSessionUser(projectId, token).catch(() => null);
  if (!acct?.id) return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { checkAppAdmin } = await import("@/lib/app-admin.server");
  return { id: String(acct.id), isAdmin: await checkAppAdmin(supabaseAdmin, projectId, acct.id) };
}

function target(params: { projectId: string; _splat?: string | undefined }) {
  if (!z.string().uuid().safeParse(params.projectId).success) return null;
  const [bucket, ...rest] = (params._splat ?? "").split("/");
  return { bucket: bucket ?? "", path: rest.join("/") };
}

// Members write only inside "<their id>/..." (the path convention apps already use for avatars, posts).
const owns = (u: { id: string; isAdmin: boolean }, path: string) => u.isAdmin || path.split("/")[0] === u.id;

export const Route = createFileRoute("/api/public/project-storage/$projectId/$")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      GET: async ({ request, params }) => {
        const t = target(params);
        const st = await import("@/lib/project-storage.server");
        const key = t && st.safeKey(t.bucket, t.path);
        if (!key || !t) return json({ error: "not_found" }, 404);
        // Only the "public" bucket is readable by anyone; other files need the owner (or an app admin).
        if (t.bucket !== "public") {
          const u = await caller(params.projectId, request);
          if (!u) return json({ error: "unauthorized" }, 401);
          if (!owns(u, t.path)) return json({ error: "forbidden" }, 403);
        }
        const r = await st.getObject(params.projectId, key);
        if (!r) return json({ error: "not_found" }, 404);
        if (r.status === 302) return new Response(null, { status: 302, headers: { ...CORS, Location: r.headers.get("Location")! } });
        return new Response(r.body, {
          headers: { ...CORS, "Content-Type": r.headers.get("Content-Type") ?? "application/octet-stream", "Cache-Control": t.bucket === "public" ? "public, max-age=3600" : "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox" },
        });
      },
      POST: async ({ request, params }) => {
        const t = target(params);
        const st = await import("@/lib/project-storage.server");
        const key = t && st.safeKey(t.bucket, t.path);
        if (!key || !t) return json({ error: "invalid_path" }, 400);
        const u = await caller(params.projectId, request);
        if (!u) return json({ error: "unauthorized" }, 401);
        if (!owns(u, t.path)) return json({ error: "forbidden", message: "You can only upload into your own folder" }, 403);
        const len = Number(request.headers.get("Content-Length") ?? 0);
        if (len > st.MAX_UPLOAD_BYTES) return json({ error: "too_large" }, 413);
        const body = await request.arrayBuffer();
        if (body.byteLength > st.MAX_UPLOAD_BYTES) return json({ error: "too_large" }, 413);
        const type = (request.headers.get("Content-Type") || "application/octet-stream").split(";")[0]!.trim().toLowerCase();
        if (!ALLOWED_TYPES.has(type)) return json({ error: "unsupported_type", message: "This file type can't be uploaded" }, 415);
        try {
          await st.putObject(params.projectId, key, body, type);
        } catch {
          return json({ error: "upload_failed" }, 502);
        }
        return json({ path: t.path, fullPath: key });
      },
      DELETE: async ({ request, params }) => {
        const t = target(params);
        const st = await import("@/lib/project-storage.server");
        const key = t && st.safeKey(t.bucket, t.path);
        if (!key || !t) return json({ error: "invalid_path" }, 400);
        const u = await caller(params.projectId, request);
        if (!u) return json({ error: "unauthorized" }, 401);
        if (!owns(u, t.path)) return json({ error: "forbidden" }, 403);
        await st.deleteObject(params.projectId, key);
        return json({ ok: true });
      },
    },
  },
});
