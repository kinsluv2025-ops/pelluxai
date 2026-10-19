import { resolveStoredKey } from "@/lib/ai/providers.server";

export async function githubOAuthConfig() {
  const clientId = await resolveStoredKey("github_client_id");
  const clientSecret = await resolveStoredKey("github_client_secret");
  return { clientId, clientSecret };
}

export async function storedGithubToken(userId: string): Promise<string | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("github_connections")
    .select("access_token")
    .eq("user_id", userId)
    .maybeSingle();
  return data?.access_token ?? null;
}
