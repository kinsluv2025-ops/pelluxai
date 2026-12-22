/** Read-only OAuth preflight. Never exchanges a real code, saves keys or returns provider text. */
export const OAUTH_TEST_CALLBACK = "https://pelluxai.com/api/public/supabase/callback";
type Check = { name: string; status: "pass" | "error" | "warning"; message: string };
export type OAuthCheckResult = { checks: Check[]; callback: string };

export async function checkSupabaseOAuth(
  credentials: { clientId: string; clientSecret: string },
  request: typeof fetch = fetch,
): Promise<OAuthCheckResult> {
  const checks: Check[] = [];
  for (const [name, value] of [["Client ID", credentials.clientId], ["Client secret", credentials.clientSecret]] as const) {
    if (!value.trim()) checks.push({ name, status: "error", message: `Enter ${name}, or save it in Admin first.` });
    else if (/\s|[^\x21-\x7e]/.test(value)) checks.push({ name, status: "error", message: `${name} contains spaces or unsupported characters. Copy the exact OAuth app value, not a project API key.` });
  }
  const result = () => ({ checks, callback: OAUTH_TEST_CALLBACK });
  if (checks.length) return result();
  checks.push({ name: "Required fields", status: "pass", message: "Both fields are present. This does not verify the credentials." });
  const params = new URLSearchParams({ client_id: credentials.clientId, redirect_uri: OAUTH_TEST_CALLBACK, response_type: "code", state: "pellux-admin-preflight", code_challenge: "a".repeat(43), code_challenge_method: "S256" });
  try {
    const response = await request(`https://api.supabase.com/v1/oauth/authorize?${params}`, { redirect: "manual", signal: AbortSignal.timeout(10_000) });
    const text = response.status >= 300 && response.status < 400 ? "" : (await response.text()).slice(0, 16_000);
    if (/redirect_uri not allowed|invalid_redirect_uri|redirect.uri.*(?:invalid|not allowed)/i.test(text)) {
      checks.push({ name: "Callback", status: "error", message: `Add ${OAUTH_TEST_CALLBACK} to your Supabase OAuth app's allowed redirect URLs, then retry.` });
    } else if (/invalid_client|client.*(?:not found|invalid)/i.test(text)) {
      checks.push({ name: "OAuth app", status: "error", message: "Supabase did not recognise this OAuth app. Check the Client ID and that the OAuth app is published." });
    } else if (response.status === 429) {
      checks.push({ name: "Callback", status: "warning", message: "Supabase rate-limited this check. Wait a minute and retry." });
    } else {
      checks.push({ name: "Callback", status: "warning", message: `No definitive callback verification was returned. Confirm ${OAUTH_TEST_CALLBACK} is allowed in your OAuth app; then complete Sign in to Supabase.` });
    }
  } catch {
    checks.push({ name: "Callback", status: "warning", message: "Could not reach Supabase's authorization service. Retry shortly; no settings were changed." });
  }
  try {
    const response = await request("https://api.supabase.com/v1/oauth/token", {
      method: "POST", redirect: "manual",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded", Authorization: `Basic ${btoa(`${credentials.clientId}:${credentials.clientSecret}`)}` },
      body: new URLSearchParams({ grant_type: "authorization_code", code: "pellux-preflight-" + crypto.randomUUID(), redirect_uri: OAUTH_TEST_CALLBACK, code_verifier: "a".repeat(43) }).toString(),
      signal: AbortSignal.timeout(10_000),
    });
    const body = await response.json().catch(() => null) as { error?: unknown } | null;
    if (body?.error === "invalid_client" || response.status === 401) {
      checks.push({ name: "Client authentication", status: "error", message: "Supabase rejected the Client ID or secret. Copy both from the same OAuth app, not from project API settings." });
    } else if (response.status === 429) {
      checks.push({ name: "Client authentication", status: "warning", message: "Supabase rate-limited this check. Wait a minute and retry." });
    } else if (body?.error === "invalid_grant") {
      checks.push({ name: "Client authentication", status: "warning", message: "Supabase rejected the deliberately invalid test code, not explicitly the client credentials. This is not proof the secret is valid: complete Sign in to Supabase to verify it." });
    } else {
      checks.push({ name: "Client authentication", status: "warning", message: "Supabase did not return a definitive credentials result. Check the OAuth app values and complete Sign in to Supabase; no credentials were saved." });
    }
  } catch {
    checks.push({ name: "Client authentication", status: "error", message: "Could not reach Supabase's token service. Retry shortly. If it persists, check service availability." });
  }
  return result();
}
