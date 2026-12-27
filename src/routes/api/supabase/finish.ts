import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { SUSPENDED_MESSAGE, isSuspended } from "@/lib/active-user.server";
import { jsonError } from "@/lib/api-guard.server";
import { authenticateRequest } from "@/lib/auth.server";

const Body = z.object({ code: z.string().min(1).max(2000), state: z.string().min(1).max(100) });

export const Route = createFileRoute("/api/supabase/finish")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const auth = await authenticateRequest(request).catch(() => null);
        if (!auth) return jsonError("You need to sign in to continue.", 401);
        if (await isSuspended(auth.supabase, auth.userId)) return jsonError(SUSPENDED_MESSAGE, 403);
        const text = await request.text().catch(() => "");
        if (text.length > 4000) return jsonError("Invalid request.", 400);
        let json: unknown;
        try { json = JSON.parse(text); } catch { return jsonError("Invalid request.", 400); }
        const body = Body.safeParse(json);
        if (!body.success) return jsonError("Invalid request.", 400);
        const { supabaseConnectComplete } = await import("@/lib/supabase-connect.server");
        const { result, cookies } = await supabaseConnectComplete(request, auth, body.data);
        const headers = new Headers({ "content-type": "application/json", "cache-control": "no-store" });
        for (const c of cookies) headers.append("Set-Cookie", c);
        return new Response(JSON.stringify(result.ok ? { ok: true } : { error: result.error }), { status: result.ok ? 200 : result.status, headers });
      },
    },
  },
});
