// Real accounts for apps built in Pellux projects. Server-only (service role).
import { codeDeliveryMessage, deliverProjectCode } from "./project-code-delivery";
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
  q = by.email ? q.ilike("email", by.email.replace(/[\\%_]/g, (c) => `\\${c}`)) : q.eq("phone", by.phone);
  const { data } = await q.maybeSingle();
  return data as any | null;
}

/** Owner-run apps (e.g. a trading dashboard) accept a new account only for the Pellux project owner's own email. */
async function assertSignupAllowed(projectId: string, email: string | null | undefined) {
  const rules = await import("./project-signup-closed");
  if (!rules.OWNER_ONLY_SIGNUP_PROJECTS.has(projectId)) return;
  const db = await admin();
  const { data: project } = await db.from("projects").select("user_id").eq("id", projectId).maybeSingle();
  const owner = project?.user_id ? await db.auth.admin.getUserById(project.user_id) : null;
  if (!rules.signupAllowedFor(projectId, email, owner?.data?.user?.email)) throw new Error("Only the app owner's email can create an account here.");
}

export async function signUp(
  projectId: string,
  input: { email?: string | undefined; phone?: string | undefined; password: string; displayName?: string | undefined },
) {
  const db = await admin();
  await assertSignupAllowed(projectId, input.email);
  const mustVerify = Boolean(input.email) && (await requiresEmailVerification(projectId));
  const mustVerifyPhone = Boolean(input.phone) && !input.email;
  if (await findAccount(projectId, input)) {
    // Answer exactly like a new sign-up when a code is required, so nobody can probe which addresses are registered.
    if (mustVerify) return { verificationRequired: true as const, email: input.email as string };
    if (mustVerifyPhone) return { verificationRequired: true as const, phone: input.phone as string };
    throw new Error("Could not create the account. If you already have one, sign in instead.");
  }
  const { data, error } = await db
    .from("project_accounts")
    .insert({
      project_id: projectId,
      email: input.email ?? null,
      phone: input.phone ?? null,
      password_hash: await hashPassword(input.password),
      provider: input.email ? "email" : "phone",
      display_name: input.displayName ?? null,
      // Only a mailbox code (or a verified Google/Apple email) proves ownership of an address.
      email_verified: false,
      phone_verified: !mustVerifyPhone,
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
  if (mustVerifyPhone) {
    try {
      await sendPhoneCode(projectId, data);
    } catch (e) {
      await db.from("project_accounts").delete().eq("id", data.id).then(() => {}, () => {});
      throw e;
    }
    return { verificationRequired: true as const, phone: data.phone as string };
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
  if (acct.phone && !acct.email && acct.phone_verified === false) {
    await sendPhoneCode(projectId, acct);
    return { verificationRequired: true as const, phone: acct.phone as string };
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
    await assertSignupAllowed(projectId, email);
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

export type AuthMethods = { email: boolean; phone: boolean; google: boolean; apple: boolean; googleCustom: boolean; appleCustom: boolean };

export function twilioReady(r: any) {
  return Boolean(r?.twilio_account_sid && r?.twilio_auth_token && r?.twilio_from);
}
export function appleReady(r: any) {
  return Boolean(r?.apple_services_id && r?.apple_team_id && r?.apple_key_id && r?.apple_private_key);
}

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
    phone: Boolean(r?.phone_enabled) && twilioReady(r),
    google: r?.google_enabled ?? true,
    apple: Boolean(r?.apple_enabled) && appleReady(r),
    googleCustom: Boolean(r?.google_client_id && r?.google_client_secret),
    appleCustom: appleReady(r),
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
    const { publishedAppUrl } = await import("@/lib/site");
    const appUrl = p?.is_published && p?.published_slug ? publishedAppUrl(p.published_slug) : undefined;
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
    await deliverProjectCode(async () => sendTemplateEmail("project-code", acct.email, {
      templateData: { code, purpose, appName: await projectName(projectId), minutes: CODE_MINUTES },
      idempotencyKey: `project-code-${row.id}`,
    }));
  } catch (e) {
    const code_ = (e as any)?.code ?? "unknown";
    console.error("project code email failed", code_);
    // Remove the unusable code so it can't be guessed or count against limits.
    await db.from("project_email_codes").delete().eq("id", row.id).then(() => {}, () => {});
    throw new Error(codeDeliveryMessage(e));
  }
}

// ---- Phone verification by SMS (owner's own Twilio account) ----
export async function sendPhoneCode(projectId: string, acct: any) {
  if (!acct?.phone) return;
  const r = await getAuthSettingsRow(projectId);
  if (!twilioReady(r)) throw new Error("Phone sign-in isn't set up for this app.");
  const db = await admin();
  const purpose = "verify";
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
  const from = String(r.twilio_from);
  const body = new URLSearchParams({ To: acct.phone, Body: `${code} is your ${await projectName(projectId)} code. It expires in ${CODE_MINUTES} minutes.` });
  if (from.startsWith("MG")) body.set("MessagingServiceSid", from);
  else body.set("From", from);
  let ok = false;
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(r.twilio_account_sid)}/Messages.json`, {
      method: "POST",
      headers: {
        authorization: `Basic ${btoa(`${r.twilio_account_sid}:${r.twilio_auth_token}`)}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body,
    });
    ok = res.ok;
    if (!ok) console.error("project sms failed", res.status);
  } catch {
    console.error("project sms failed", "network");
  }
  if (!ok) {
    await db.from("project_email_codes").delete().eq("id", row.id).then(() => {}, () => {});
    throw new Error("We couldn't send a text to this number. Check it and try again, or contact the app owner.");
  }
}

export async function verifyPhone(projectId: string, phone: string, code: string) {
  const acct = await findAccount(projectId, { phone });
  if (!acct) throw new Error("Wrong code. Check the text and try again.");
  await checkCode(projectId, acct, "verify", code);
  const db = await admin();
  await db.from("project_accounts").update({ phone_verified: true }).eq("id", acct.id);
  return { token: await createSession(projectId, acct.id), user: toPublic(acct) };
}

export async function resendPhoneCode(projectId: string, phone: string) {
  const acct = await findAccount(projectId, { phone });
  if (acct && acct.phone_verified === false) await sendPhoneCode(projectId, acct);
}

// ---- Apple sign-in (owner's own Apple Developer keys) ----
function b64url(bytes: Uint8Array | string) {
  const b = typeof bytes === "string" ? btoa(bytes) : btoa(String.fromCharCode(...bytes));
  return b.replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

/** Apple requires a short-lived ES256 JWT, signed with the owner's .p8 key, as the client secret. */
export async function appleClientSecret(r: any) {
  const pem = String(r.apple_private_key).replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "ES256", kid: r.apple_key_id }));
  const body = b64url(JSON.stringify({ iss: r.apple_team_id, iat: now, exp: now + 300, aud: "https://appleid.apple.com", sub: r.apple_services_id }));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(new Uint8Array(sig))}`;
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
