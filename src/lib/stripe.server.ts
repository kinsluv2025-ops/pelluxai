// Stripe access using the REST API over fetch, so it works in the edge runtime.
// Keys are read from the admin-managed credential store first, environment
// variables second, and never leave the server.

import { resolveStoredKey } from "@/lib/ai/providers.server";
import { selectStripeSecretKey } from "@/lib/stripe-key";

const STRIPE_API = "https://api.stripe.com/v1";

export async function stripeSecretKey(): Promise<string> {
  const fallback = process.env["STRIPE_SECRET_KEY"] ?? "";
  return selectStripeSecretKey(await resolveStoredKey("stripe", fallback), fallback);
}

export async function stripeWebhookSecret(): Promise<string> {
  return resolveStoredKey("stripe_webhook", process.env["STRIPE_WEBHOOK_SECRET"] ?? "");
}

export class StripeNotConfiguredError extends Error {
  status = 503;
  constructor() {
    super("Payments are not set up yet. Add your payment details in the admin panel.");
  }
}

function encodeForm(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");
}

export async function stripeRequest<T>(
  path: string,
  params: Record<string, string>,
  options: { method?: "POST" | "GET"; idempotencyKey?: string } = {},
): Promise<T> {
  const key = await stripeSecretKey();
  if (!key) throw new StripeNotConfiguredError();

  const res = await fetch(`${STRIPE_API}${path}`, {
    method: options.method ?? "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/x-www-form-urlencoded",
      ...(options.idempotencyKey ? { "Idempotency-Key": options.idempotencyKey } : {}),
    },
    ...(options.method === "GET" ? {} : { body: encodeForm(params) }),
  });

  const json = (await res.json()) as T & { error?: { message?: string } };
  if (!res.ok) {
    console.error("[stripe] request failed", path, res.status);
    if (res.status === 401) throw new StripeNotConfiguredError();
    throw new Error("The payment service could not complete this request.");
  }
  return json;
}

/** Verifies the `stripe-signature` header against the raw request body. */
export async function verifyStripeSignature(
  rawBody: string,
  header: string | null,
  secret: string,
): Promise<boolean> {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(
    header.split(",").map((piece) => {
      const [k = "", ...rest] = piece.trim().split("=");
      return [k, rest.join("=")];
    }),
  ) as Record<string, string>;

  const timestamp = parts["t"];
  const signature = parts["v1"];
  if (!timestamp || !signature) return false;

  // Reject replays older than five minutes.
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > 300) return false;

  const encoder = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(`${timestamp}.${rawBody}`));
  const expected = Array.from(new Uint8Array(mac))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}
