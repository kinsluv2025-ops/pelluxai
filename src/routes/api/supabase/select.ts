import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { SUSPENDED_MESSAGE, isSuspended } from "@/lib/active-user.server";
import { jsonError } from "@/lib/api-guard.server";
import { authenticateRequest } from "@/lib/auth.server";

const Body = z.object({ ref: z.string().regex(/^[a-z0-9]{16,32}$/), projectId: z.string().uuid() });

export const Route = createFileRoute("/api/supabase/select")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const auth = await authenticateRequest(request).catch(() => null);
        if (!auth) return jsonError("You need to sign in to continue.", 401);
        if (await isSuspended(auth.supabase, auth.userId)) return jsonError(SUSPENDED_MESSAGE, 403);
        const text = await request.text().catch(() => "");
        if (text.length > 2000) return jsonError("Invalid request.", 400);
        let json: unknown;
        try { json = JSON.parse(text); } catch { return jsonError("Invalid request.", 400); }
        const body = Body.safeParse(json);
        if (!body.success) return jsonError("Invalid request.", 400);
        const { supabaseSelectProject } = await import("@/lib/supabase-connect.server");
        const result = await supabaseSelectProject(auth, body.data);
        if (!result.ok) return jsonError(result.error, result.status);
        return new Response(JSON.stringify(result), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
      },
    },
  },
});
