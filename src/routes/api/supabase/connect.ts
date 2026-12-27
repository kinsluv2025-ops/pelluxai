import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/supabase/connect")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { supabaseConnectStart } = await import("@/lib/supabase-connect.server");
        return supabaseConnectStart(request);
      },
    },
  },
});
