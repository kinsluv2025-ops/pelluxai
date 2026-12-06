// Server-side enforcement of account suspension.
// A valid JWT is not enough: suspended accounts must be rejected immediately
// instead of staying usable until their token expires.
import { createMiddleware } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";

export const SUSPENDED_MESSAGE = "This account has been suspended.";

export async function isSuspended(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("profiles")
    .select("suspended")
    .eq("id", userId)
    .maybeSingle();
  if (error) return true; // fail closed: an unverifiable account is treated as suspended
  return data?.suspended === true;
}

/** requireSupabaseAuth + rejection of suspended accounts. */
export const requireActiveUser = createMiddleware({ type: "function" })
  .middleware([requireSupabaseAuth])
  .server(async ({ next, context }) => {
    if (await isSuspended(context.supabase, context.userId)) {
      throw new Error(SUSPENDED_MESSAGE);
    }
    return next();
  });
