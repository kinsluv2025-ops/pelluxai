import { createFileRoute } from "@tanstack/react-router";

// Retired: the old duplicate once-a-minute runner. Bots now run only through /api/public/bot-cron,
// so this address does nothing and can never place orders.
export const Route = createFileRoute("/api/public/bot-runner")({
  server: {
    handlers: {
      POST: async () => Response.json({ error: "retired", use: "/api/public/bot-cron" }, { status: 410 }),
    },
  },
});
