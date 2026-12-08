// Real LuxMail-style mailboxes: hashed passwords, own sign-in sessions, stored in/out messages.
// Tables are service-role only; every caller goes through these helpers.
import { hashPassword, verifyPassword } from "@/lib/project-auth.server";

const ADDR = /^[a-z0-9._-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const SEND_DOMAIN = "pelluxai.com";
const INBOX_DOMAIN = "inbox.pelluxai.com";

async function sha(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function checkMailboxInput(address: string, password: string) {
  if (!ADDR.test(address)) return "Enter a valid address, like marketing@pelluxai.com.";
  if (password.length < 8 || password.length > 128) return "Password must be 8–128 characters.";
  return null;
}

export async function createMailbox(db: any, projectId: string, address: string, password: string, quota: number) {
  address = address.trim().toLowerCase();
  const bad = checkMailboxInput(address, password);
  if (bad) return { error: bad };
  const { count } = await db.from("app_mailboxes").select("id", { count: "exact", head: true }).eq("project_id", projectId);
  if ((count ?? 0) >= 50) return { error: "Mailbox limit reached (50)." };
  const { data, error } = await db.from("app_mailboxes").insert({ project_id: projectId, address, password_hash: await hashPassword(password), quota_gb: Math.min(50, Math.max(1, quota | 0)) }).select("id, address, quota_gb, status, created_at").single();
  if (error) return { error: error.code === "23505" ? "That address already exists." : "Couldn't create the mailbox." };
  return { mailbox: data };
}

export async function listMailboxes(db: any, projectId: string) {
  const { data } = await db.from("app_mailboxes").select("id, address, quota_gb, status, created_at").eq("project_id", projectId).order("created_at");
  return data ?? [];
}

export async function deleteMailbox(db: any, projectId: string, id: string) {
  await db.from("app_mailboxes").delete().eq("project_id", projectId).eq("id", id);
}

export async function setMailboxPassword(db: any, projectId: string, id: string, password: string) {
  if (password.length < 8 || password.length > 128) return { error: "Password must be 8–128 characters." };
  const { data, error } = await db.from("app_mailboxes").update({ password_hash: await hashPassword(password), session_hash: null, session_expires_at: null }).eq("project_id", projectId).eq("id", id).select("id");
  if (error || !data?.length) return { error: "Could not update mailbox password." };
  return { ok: true };
}

export async function mailboxLogin(db: any, projectId: string, address: string, password: string) {
  const { data: box } = await db.from("app_mailboxes").select("id, address, password_hash, status").eq("project_id", projectId).eq("address", address.trim().toLowerCase()).maybeSingle();
  const ok = await verifyPassword(password, box?.password_hash ?? null);
  if (!box || !ok) return { error: "Wrong address or password." };
  if (box.status !== "active") return { error: "This mailbox is suspended." };
  const token = crypto.randomUUID() + crypto.randomUUID();
  await db.from("app_mailboxes").update({ session_hash: await sha(token), session_expires_at: new Date(Date.now() + 7 * 86400_000).toISOString() }).eq("id", box.id);
  return { token, address: box.address };
}

export async function mailboxFromToken(db: any, projectId: string, token: string) {
  if (!token || token.length < 40 || token.length > 200) return null;
  const { data } = await db.from("app_mailboxes").select("id, address, status, session_expires_at").eq("project_id", projectId).eq("session_hash", await sha(token)).maybeSingle();
  if (!data || data.status !== "active" || Date.parse(data.session_expires_at) < Date.now()) return null;
  return data as { id: string; address: string };
}

export async function mailboxLogout(db: any, id: string) {
  await db.from("app_mailboxes").update({ session_hash: null }).eq("id", id);
}

export async function mailboxMessages(db: any, id: string) {
  const { data } = await db.from("app_mailbox_messages").select("id, direction, from_addr, to_addr, subject, body, created_at").eq("mailbox_id", id).order("created_at", { ascending: false }).limit(200);
  return data ?? [];
}

/** Sends from a mailbox through Resend; replies come back to <local>@inbox.pelluxai.com. */
export async function mailboxSend(db: any, box: { id: string; address: string }, key: string | null, to: string, subject: string, text: string) {
  const [local, domain] = box.address.split("@");
  if (!domain || !local) return {error:"Invalid mailbox sender address."};
  if (!key) return { error: "Email sending isn't set up yet." };
  to = to.trim();
  if (to.length > 254 || !/^[^\s@<>,]+@[^\s@<>,.]+(?:\.[^\s@<>,.]+)+$/.test(to)) return { error: "Enter a valid recipient address." };
  subject = subject.trim().slice(0, 200); text = text.slice(0, 20000);
  if (!subject || !text.trim()) return { error: "Add a subject and a message." };
  const since = new Date(Date.now() - 86400_000).toISOString();
  const { count } = await db.from("app_mailbox_messages").select("id", { count: "exact", head: true }).eq("mailbox_id", box.id).eq("direction", "out").gte("created_at", since);
  if ((count ?? 0) >= 50) return { error: "Daily sending limit reached (50 emails)." };
  const { count: hourCount } = await db.from("app_mailbox_messages").select("id", { count: "exact", head: true }).eq("mailbox_id", box.id).eq("direction", "out").gte("created_at", new Date(Date.now() - 3600_000).toISOString());
  if ((hourCount ?? 0) >= 10) return { error: "Hourly sending limit reached (10 emails). Try again later." };
  const { domainRecords } = await import("@/lib/luxmail-management.server");
  const { signingReady, saveDelivery } = await import("@/lib/luxmail-delivery.server");
  const signing = await domainRecords(domain,key);
  if (!signingReady(signing)) return {error:"Sender signing is not ready. Verify the provider domain and publish every SPF/DKIM record in Domains before sending."};
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: box.address, to: [to], subject, text, reply_to: [domain === SEND_DOMAIN ? `${local}@${INBOX_DOMAIN}` : box.address] }) }).catch(() => null);
  if (!r || !r.ok) return { error: "The email couldn't be sent right now. Try again shortly." };
  const accepted:any=await r.json();
  const providerId=String(accepted.id??"");
  const {data:owner,error:ownerError}=await db.from("app_mailboxes").select("project_id").eq("id",box.id).maybeSingle();
  if(ownerError||!owner)return {error:"Email was accepted but its log could not be saved. Do not resend."};
  const at=new Date().toISOString();
  await saveDelivery(db,owner.project_id,providerId,{from:box.address,to,subject,at,status:"accepted",mailboxId:box.id});
  const { data, error: saveError } = await db.from("app_mailbox_messages").insert({ mailbox_id: box.id, external_id:providerId, direction: "out", from_addr: box.address, to_addr: to, subject, body: text }).select("id, direction, from_addr, to_addr, subject, body, created_at").single();
  if(saveError)return {error:"Email was accepted but the sent copy could not be saved. Do not resend."};
  return { message: data };
}

/** Files an inbound email into every project mailbox whose address (or inbox alias) it was sent to. */
export async function fileInbound(db: any, projectId: string, msg: { id: string; from: string; to: string; subject: string; text: string; receivedAt: string }) {
  const rcpts: string[] = msg.to.toLowerCase().match(/[a-z0-9._+-]+@[a-z0-9.-]+/g) ?? [];
  const wanted = new Set<string>();
  for (const a of rcpts) { const [l, d] = a.split("@"); wanted.add(d === INBOX_DOMAIN ? `${l}@${SEND_DOMAIN}` : a); }
  if (!wanted.size) return;
  const { data: boxes } = await db.from("app_mailboxes").select("id").eq("project_id", projectId).in("address", [...wanted]);
  const { aliases } = await import("@/lib/luxmail-management.server");
  const matches = (await aliases(db, projectId)).filter((a: any) => rcpts.includes(a.address)).map((a: any) => a.mailboxId);
  const { data: targets } = matches.length ? await db.from("app_mailboxes").select("id").eq("project_id", projectId).eq("status", "active").in("id", matches) : { data: [] };
  const ids = new Set<string>([...(boxes ?? []), ...(targets ?? [])].map((b: any) => b.id));
  for (const id of ids) {
    const { error } = await db.from("app_mailbox_messages").upsert({ mailbox_id: id, direction: "in", external_id: msg.id, from_addr: msg.from, to_addr: msg.to, subject: msg.subject, body: msg.text, created_at: msg.receivedAt }, { onConflict: "mailbox_id,external_id", ignoreDuplicates: true });
    if (error) throw error;
  }
}
