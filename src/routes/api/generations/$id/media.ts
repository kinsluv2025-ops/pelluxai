import { createFileRoute } from "@tanstack/react-router";
import { authenticateRequest } from "@/lib/auth.server";
import { isSuspended, SUSPENDED_MESSAGE } from "@/lib/active-user.server";
import { jsonError } from "@/lib/api-guard.server";

export const Route = createFileRoute("/api/generations/$id/media")({
  server: { handlers: { GET: async ({ request, params }) => {
    const auth = await authenticateRequest(request).catch(() => null);
    if (!auth) return jsonError("Sign in to view this image.", 401);
    if (await isSuspended(auth.supabase, auth.userId)) return jsonError(SUSPENDED_MESSAGE, 403);
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) return jsonError("Image not found.", 404);
    // Large inline images can hit transient read failures when the gallery
    // loads many at once, so retry a few times before giving up.
    let data: { output_url: string | null } | null = null;
    let error: unknown = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await auth.supabase.from("generations")
        .select("output_url").eq("id", params.id).eq("user_id", auth.userId).maybeSingle();
      data = res.data; error = res.error;
      if (!error) break;
      await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
    }
    if (error) {
      console.error("generation media read failed", params.id, error);
      return jsonError("Could not load this image.", 503);
    }
    const match = data?.output_url?.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/);
    if (!match) return jsonError("Image not found.", 404);
    const [, mime, base64] = match;
    if (!mime || !base64) return jsonError("Image not found.", 404);
    return new Response(Buffer.from(base64, "base64"), {
      headers: { "content-type": mime, "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
    });
  } } },
});