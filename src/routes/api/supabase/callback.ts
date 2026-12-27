import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/supabase/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { supabaseConnectFinish } = await import("@/lib/supabase-connect.server");
        return supabaseConnectFinish(request);
      },
    },
  },
});
