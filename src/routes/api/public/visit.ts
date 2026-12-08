import { createFileRoute } from "@tanstack/react-router";
import { deviceFrom } from "@/lib/visits";

// Anonymous page-view beacon: write-only, returns nothing private.
export const Route = createFileRoute("/api/public/visit")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const text = await request.text();
        if (text.length > 2000) return new Response(null, { status: 413 });
        let b: { s?: unknown; p?: unknown; r?: unknown } = {};
        try { b = JSON.parse(text); } catch { return new Response(null, { status: 400 }); }
        const s = typeof b.s === "string" ? b.s.slice(0, 64) : "";
        const p = typeof b.p === "string" && b.p.startsWith("/") ? b.p.slice(0, 200) : "";
        if (!s || !p) return new Response(null, { status: 400 });
        let ref: string | null = null;
        if (typeof b.r === "string" && b.r) {
          try { const h = new URL(b.r).hostname.replace(/^www\./, ""); const self = new URL(request.url).hostname.replace(/^www\./, ""); ref = h && h !== self ? h.slice(0, 100) : null; } catch { ref = null; }
        }
        const country = (request.headers.get("cf-ipcountry") || "").slice(0, 2).toUpperCase() || null;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        await supabaseAdmin.from("site_visits").insert({ session_id: s, path: p, referrer: ref, country: country === "XX" ? null : country, device: deviceFrom(request.headers.get("user-agent") || "") });
        return new Response(null, { status: 204 });
      },
    },
  },
});
