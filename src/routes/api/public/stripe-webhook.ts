// Stripe calls this endpoint when a payment completes. The signature is
// verified before anything is written, so nobody can grant themselves credits.
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/stripe-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { stripeWebhookSecret, verifyStripeSignature } = await import("@/lib/stripe.server");

        const raw = await request.text();
        const secret = await stripeWebhookSecret();
        if (!secret) return new Response("Webhook secret not configured", { status: 503 });

        const valid = await verifyStripeSignature(
          raw,
          request.headers.get("stripe-signature"),
          secret,
        );
        if (!valid) return new Response("Invalid signature", { status: 401 });

        let event: {
          type?: string;
          data?: { object?: Record<string, unknown> };
        };
        try {
          event = JSON.parse(raw);
        } catch {
          return new Response("Invalid payload", { status: 400 });
        }

        if (event.type !== "checkout.session.completed") {
          return new Response("ignored", { status: 200 });
        }

        const session = event.data?.object ?? {};
        const metadata = (session["metadata"] ?? {}) as Record<string, string>;
        const sessionId = String(session["id"] ?? "");
        const userId = metadata["user_id"];
        const credits = Number(metadata["credits"] ?? 0);

        if (!userId || !credits || !sessionId) {
          return new Response("missing metadata", { status: 200 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        // Idempotency: only the first completion for this session grants credits.
        const { data: updated } = await supabaseAdmin
          .from("credit_purchases")
          .update({ status: "completed", completed_at: new Date().toISOString() })
          .eq("stripe_session_id", sessionId)
          .neq("status", "completed")
          .select("id");

        if (!updated || updated.length === 0) {
          return new Response("already processed", { status: 200 });
        }

        await supabaseAdmin.rpc("grant_credits", { _user_id: userId, _amount: credits });

        return new Response("ok", { status: 200 });
      },
    },
  },
});
