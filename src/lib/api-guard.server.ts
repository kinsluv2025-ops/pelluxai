// Shared security envelope for every /api/* endpoint: authentication,
// body-size cap, JSON parsing, schema validation and per-user rate limiting.
// Endpoints must not re-implement these checks ad hoc.
import type { z } from "zod";

import { authenticateRequest } from "@/lib/auth.server";
import { isSuspended, SUSPENDED_MESSAGE } from "@/lib/active-user.server";
import { checkRateLimit } from "@/lib/rate-limit.server";

export const MAX_BODY_BYTES = 6_000_000; // covers small inline attachments

/** Per-operation limits (requests per minute, per user). */
export const RATE_LIMITS = {
  chat: { limit: 30, windowMs: 60_000 },
  image: { limit: 15, windowMs: 60_000 },
  video: { limit: 6, windowMs: 60_000 },
  videoStatus: { limit: 120, windowMs: 60_000 },
  code: { limit: 20, windowMs: 60_000 },
  ocr: { limit: 20, windowMs: 60_000 },
  project: { limit: 8, windowMs: 60_000 },
  "project-auth": { limit: 10, windowMs: 60_000 },
} as const;

export type RateLimitOperation = keyof typeof RATE_LIMITS;

export function jsonError(message: string, status: number) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

export class GuardFailure extends Error {
  response: Response;
  constructor(response: Response) {
    super("guard failure");
    this.response = response;
  }
}

export function enforceRateLimit(operation: RateLimitOperation, userId: string) {
  const { limit, windowMs } = RATE_LIMITS[operation];
  checkRateLimit(`${operation}:${userId}`, limit, windowMs);
}

/**
 * Authenticates the caller, validates the JSON body and applies the rate
 * limit for the operation. Throws `GuardFailure` carrying the HTTP response.
 */
export async function guardApiRequest<T>(
  request: Request,
  operation: RateLimitOperation,
  schema: z.ZodType<T>,
  options: { maxBodyBytes?: number } = {},
) {
  const auth = await authenticateRequest(request).catch(() => null);
  if (!auth) throw new GuardFailure(jsonError("You need to sign in to continue.", 401));

  if (await isSuspended(auth.supabase, auth.userId)) {
    throw new GuardFailure(jsonError(SUSPENDED_MESSAGE, 403));
  }

  const raw = await request.text();
  if (raw.length > (options.maxBodyBytes ?? MAX_BODY_BYTES)) {
    throw new GuardFailure(jsonError("Request is too large.", 413));
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new GuardFailure(jsonError("Invalid request.", 400));
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new GuardFailure(jsonError("Invalid request.", 400));

  try {
    enforceRateLimit(operation, auth.userId);
  } catch (error) {
    throw new GuardFailure(
      jsonError(error instanceof Error ? error.message : "Rate limit reached.", 429),
    );
  }

  return { auth, data: parsed.data };
}
