import { createFileRoute } from "@tanstack/react-router";

import { GATEWAY_CORS, GATEWAY_MODELS } from "@/lib/gateway-models";

/** OpenAI-compatible model list for the Pellux AI Gateway. */
export const Route = createFileRoute("/api/public/v1/models")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: GATEWAY_CORS }),
      GET: async () =>
        new Response(
          JSON.stringify({
            object: "list",
            data: GATEWAY_MODELS.map((id) => ({ id, object: "model", created: 1735689600, owned_by: "pellux" })),
          }),
          { headers: { ...GATEWAY_CORS, "content-type": "application/json" } },
        ),
    },
  },
});
