// Real accounts for apps built in Pellux projects. Server-only (service role).
const enc = new TextEncoder();
const SESSION_DAYS = 30;

function hex(buf: ArrayBuffer) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function hashPassword(password: string, saltHex?: string) {
  const salt = saltHex
    ? new Uint8Array(saltHex.match(/../g)!.map((h) => parseInt(h, 16)))
    : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 100_000 },
    key,
    256,
  );
  return `pbkdf2$${hex(salt.buffer as ArrayBuffer)}$${hex(bits)}`;
}

export async function verifyPassword(password: string, stored: string | null) {
  if (!stored?.startsWith("pbkdf2$")) return false;
  const [, salt, expected] = stored.split("$");
  const actual = (await hashPassword(password, salt)).split("$")[2]!;
  if (actual.length !== expected!.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ expected!.charCodeAt(i);
  return diff === 0;
}

async function sha256(v: string) {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(v)));
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

export type PublicAccount = {
  id: string;
  email: string | null;
  phone: string | null;
  provider: string;
  displayName: string | null;
};

function toPublic(r: any): PublicAccount {
  return { id: r.id, email: r.email, phone: r.phone, provider: r.provider, displayName: r.display_name };
}

export async function projectExists(projectId: string) {
  const db = await admin();
  const { data } = await db.from("projects").select("id").eq("id", projectId).maybeSingle();
  return Boolean(data);
}

export async function createSession(projectId: string, accountId: string) {
  const db = await admin();
  const token = hex(crypto.getRandomValues(new Uint8Array(32)).buffer as ArrayBuffer);
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString();
  const { error } = await db
    .from("project_sessions")
    .insert({ token_hash: await sha256(token), account_id: accountId, project_id: projectId, expires_at: expires });
  if (error) throw new Error("Could not start a session.");
  await db.from("project_accounts").update({ last_sign_in_at: new Date().toISOString() }).eq("id", accountId);
  return token;
}

export async function findAccount(projectId: string, by: { email?: string | undefined; phone?: string | undefined }) {
  const db = await admin();
  let q = db.from("project_accounts").select("*").eq("project_id", projectId);
  q = by.email ? q.ilike("email", by.email) : q.eq("phone", by.phone);
  const { data } = await q.maybeSingle();
  return data as any | null;
}

export async function signUp(
  projectId: string,
  input: { email?: string | undefined; phone?: string | undefined; password: string; displayName?: string | undefined },
) {
  if (await findAccount(projectId, input)) throw new Error("An account with these details already exists. Sign in instead.");
  const db = await admin();
  const mustVerify = Boolean(input.email) && (await requiresEmailVerification(projectId));
  const { data, error } = await db
    .from("project_accounts")
    .insert({
      project_id: projectId,
      email: input.email ?? null,
      phone: input.phone ?? null,
      password_hash: await hashPassword(input.password),
      provider: input.email ? "email" : "phone",
      display_name: input.displayName ?? null,
      email_verified: !mustVerify,
    })
    .select("*")
    .single();
  if (error) throw new Error("Could not create the account.");
  if (mustVerify) {
    try {
      await sendEmailCode(projectId, data, "verify");
    } catch (e) {
      // Don't leave a half-made account behind, so the person can simply try again later.
      await db.from("project_accounts").delete().eq("id", data.id).then(() => {}, () => {});
      throw e;
    }
    return { verificationRequired: true as const, email: data.email as string };
  }
  await sendProjectWelcome(projectId, data);
  return { token: await createSession(projectId, data.id), user: toPublic(data) };
}

export async function signIn(projectId: string, input: { email?: string | undefined; phone?: string | undefined; password: string }) {
  const acct = await findAccount(projectId, input);
  if (!acct || !(await verifyPassword(input.password, acct.password_hash))) {
    throw new Error("Wrong details or password.");
  }
  if (acct.email && acct.email_verified === false && (await requiresEmailVerification(projectId))) {
    await sendEmailCode(projectId, acct, "verify");
    return { verificationRequired: true as const, email: acct.email as string };
  }
  return { token: await createSession(projectId, acct.id), user: toPublic(acct) };
}

/** Google/Apple: link by verified email, creating the account if needed. */
export async function linkSocial(
  projectId: string,
  email: string,
  provider: string,
  displayName: string | null,
  nonce?: string,
) {
  const db = await admin();
  let acct = await findAccount(projectId, { email });
  if (!acct) {
    const { data, error } = await db
      .from("project_accounts")
      .insert({ project_id: projectId, email, provider, display_name: displayName })
      .select("*")
      .single();
    if (error) throw new Error("Could not create the account.");
    acct = data;
    await sendProjectWelcome(projectId, acct);
  }
  if (nonce) await parkHandoff(projectId, acct.id, nonce);
  return { token: await createSession(projectId, acct.id), user: toPublic(acct) };
}

export async function getSessionUser(projectId: string, token: string) {
  const db = await admin();
  const { data } = await db
    .from("project_sessions")
    .select("expires_at, project_accounts(*)")
    .eq("token_hash", await sha256(token))
    .eq("project_id", projectId)
    .maybeSingle();
  if (!data || new Date(data.expires_at) < new Date()) return null;
  return toPublic(data.project_accounts);
}

export async function signOut(token: string) {
  const db = await admin();
  await db.from("project_sessions").delete().eq("token_hash", await sha256(token));
}

/** Popup handoff: the OAuth popup parks a 10‑minute session under a secret nonce the app then claims. */
export async function parkHandoff(projectId: string, accountId: string, nonce: string) {
  const db = await admin();
  const hash = await sha256(`handoff:${nonce}`);
  await db.from("project_sessions").delete().eq("token_hash", hash);
  const { error } = await db.from("project_sessions").insert({
    token_hash: hash,
    account_id: accountId,
    project_id: projectId,
    expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
  });
  if (error) throw new Error("Could not finish sign-in.");
}

export async function claimHandoff(projectId: string, nonce: string) {
  const db = await admin();
  const hash = await sha256(`handoff:${nonce}`);
  const { data } = await db
    .from("project_sessions")
    .select("account_id, expires_at, project_accounts(*)")
    .eq("token_hash", hash)
    .eq("project_id", projectId)
    .maybeSingle();
  if (!data) return null;
  await db.from("project_sessions").delete().eq("token_hash", hash);
  if (new Date(data.expires_at) < new Date()) return null;
  return { token: await createSession(projectId, data.account_id), user: toPublic(data.project_accounts) };
}

export type AuthMethods = { email: boolean; phone: boolean; google: boolean; apple: boolean; googleCustom: boolean };

export async function getAuthSettingsRow(projectId: string) {
  const db = await admin();
  const { data } = await db.from("project_auth_settings").select("*").eq("project_id", projectId).maybeSingle();
  return data as any | null;
}

/** Public-safe: which sign-in methods a project's app offers. */
export async function getAuthMethods(projectId: string): Promise<AuthMethods> {
  const r = await getAuthSettingsRow(projectId);
  return {
    email: r?.email_enabled ?? true,
    phone: r?.phone_enabled ?? true,
    google: r?.google_enabled ?? true,
    apple: r?.apple_enabled ?? true,
    googleCustom: Boolean(r?.google_client_id && r?.google_client_secret),
  };
}

export async function createOAuthState(projectId: string, nonce: string) {
  const db = await admin();
  const state = hex(crypto.getRandomValues(new Uint8Array(24)).buffer as ArrayBuffer);
  await db.from("project_oauth_states").delete().lt("created_at", new Date(Date.now() - 15 * 60_000).toISOString());
  const { error } = await db.from("project_oauth_states").insert({ state_hash: await sha256(state), project_id: projectId, nonce });
  if (error) throw new Error("Could not start sign-in.");
  return state;
}

export async function consumeOAuthState(state: string) {
  const db = await admin();
  const hash = await sha256(state);
  const { data } = await db.from("project_oauth_states").select("*").eq("state_hash", hash).maybeSingle();
  if (!data) return null;
  await db.from("project_oauth_states").delete().eq("state_hash", hash);
  if (Date.now() - new Date(data.created_at).getTime() > 15 * 60_000) return null;
  return { projectId: data.project_id as string, nonce: data.nonce as string };
}

// ---- Email verification & password reset (6-digit codes) ----
const CODE_MINUTES = 15;

export async function requiresEmailVerification(projectId: string) {
  const r = await getAuthSettingsRow(projectId);
  return Boolean(r?.require_email_verification);
}

async function projectName(projectId: string) {
  const db = await admin();
  const { data } = await db.from("projects").select("name").eq("id", projectId).maybeSingle();
  return (data?.name as string) || "your app";
}

/** One-time welcome email for a new project account. Never blocks sign-up. */
export async function sendProjectWelcome(projectId: string, acct: any) {
  if (!acct?.email || !acct?.id) return;
  try {
    const db = await admin();
    const { data: p } = await db
      .from("projects")
      .select("name, published_slug, is_published")
      .eq("id", projectId)
      .maybeSingle();
    const { SITE_URL } = await import("@/lib/site");
    const appUrl = p?.is_published && p?.published_slug ? `${SITE_URL}/p/${p.published_slug}` : undefined;
    const name = typeof acct.display_name === "string" && acct.display_name ? acct.display_name.split(" ")[0] : undefined;
    const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
    await sendTemplateEmail("project-welcome", acct.email, {
      templateData: { name, appName: (p?.name as string) || "our app", appUrl },
      idempotencyKey: `project-welcome-${acct.id}`,
    });
  } catch (e) {
    console.error("project welcome email failed", (e as any)?.code ?? "unknown");
  }
}

export async function sendEmailCode(projectId: string, acct: any, purpose: "verify" | "reset") {
  if (!acct?.email) return;
  const db = await admin();
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, "0");
  await db.from("project_email_codes").delete().eq("account_id", acct.id).eq("purpose", purpose);
  const { data: row, error } = await db
    .from("project_email_codes")
    .insert({
      project_id: projectId,
      account_id: acct.id,
      purpose,
      code_hash: await sha256(`${acct.id}:${purpose}:${code}`),
      expires_at: new Date(Date.now() + CODE_MINUTES * 60_000).toISOString(),
    })
    .select("id")
    .single();
  if (error) throw new Error("Could not create a code.");
  const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
  try {
    await sendTemplateEmail("project-code", acct.email, {
      templateData: { code, purpose, appName: await projectName(projectId), minutes: CODE_MINUTES },
      idempotencyKey: `project-code-${row.id}`,
    });
  } catch (e) {
    const code_ = (e as any)?.code ?? "unknown";
    console.error("project code email failed", code_);
    // Remove the unusable code so it can't be guessed or count against limits.
    await db.from("project_email_codes").delete().eq("id", row.id).then(() => {}, () => {});
    if (code_ === "no_matching_sender" || code_ === "domain_not_verified" || code_ === "emails_disabled") {
      throw new Error("Email sending isn't set up for this app yet. Ask the app owner to finish email setup, then try again.");
    }
    throw new Error("We couldn't send the email right now. Try again in a minute.");
  }
}

async function checkCode(projectId: string, acct: any, purpose: "verify" | "reset", code: string) {
  const db = await admin();
  const { data } = await db
    .from("project_email_codes")
    .select("*")
    .eq("account_id", acct.id)
    .eq("project_id", projectId)
    .eq("purpose", purpose)
    .maybeSingle();
  if (!data || new Date(data.expires_at) < new Date() || data.attempts >= 5) {
    throw new Error("This code has expired. Ask for a new one.");
  }
  if (data.code_hash !== (await sha256(`${acct.id}:${purpose}:${code}`))) {
    await db.from("project_email_codes").update({ attempts: data.attempts + 1 }).eq("id", data.id);
    throw new Error("Wrong code. Check the email and try again.");
  }
  await db.from("project_email_codes").delete().eq("id", data.id);
}

export async function verifyEmail(projectId: string, email: string, code: string) {
  const acct = await findAccount(projectId, { email });
  if (!acct) throw new Error("Wrong code. Check the email and try again.");
  await checkCode(projectId, acct, "verify", code);
  const db = await admin();
  await db.from("project_accounts").update({ email_verified: true }).eq("id", acct.id);
  if (!acct.email_verified) await sendProjectWelcome(projectId, acct);
  return { token: await createSession(projectId, acct.id), user: toPublic(acct) };
}

export async function resendVerification(projectId: string, email: string) {
  const acct = await findAccount(projectId, { email });
  if (acct && !acct.email_verified) await sendEmailCode(projectId, acct, "verify");
}

export async function requestPasswordReset(projectId: string, email: string) {
  const acct = await findAccount(projectId, { email });
  if (acct?.password_hash) await sendEmailCode(projectId, acct, "reset");
}

export async function resetPassword(projectId: string, email: string, code: string, password: string) {
  const acct = await findAccount(projectId, { email });
  if (!acct) throw new Error("Wrong code. Check the email and try again.");
  await checkCode(projectId, acct, "reset", code);
  const db = await admin();
  await db.from("project_sessions").delete().eq("account_id", acct.id);
  await db
    .from("project_accounts")
    .update({ password_hash: await hashPassword(password), email_verified: true })
    .eq("id", acct.id);
  return { token: await createSession(projectId, acct.id), user: toPublic(acct) };
}
