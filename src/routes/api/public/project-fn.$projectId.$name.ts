import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

// Native Pellux versions of a project's bot functions (bot-control, bot-tick, lbank-balance).
// Callers authenticate with their PelluxAuth project session token; data is scoped to that account.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: CORS });

const NAMES = ["bot-control", "bot-tick", "lbank-balance", "mail-store", "app-admin", "app-data", "send-email", "app-db", "vibesave-video", "vibesave-install-event", "vibesave-banner-event", "mailbox"] as const;
const SECRET_KEYS = new Set(["lbank_api_key", "lbank_secret_key", "api_key", "secret_key", "supabase_key", "vps_api_key", "proxy_ip", "node_proxy"]);
const body = z
  .object({
    action: z.enum(["status", "start", "stop", "balance", "get-config", "set-config", "set-order-ranges", "set-active-trade", "get-stats", "flow-stats", "test-keys", "order-check", "volume-hourly", "get-state", "set-state", "whoami", "visits", "tags-get", "tags-stats", "tags-check", "tags-networks-save", "tags-save", "tags-file", "socials-get", "socials-save", "pages-get", "pages-save", "adsense-readiness", "install-get", "install-save", "apps-get", "apps-save", "list-users", "get-payments", "set-payments", "set-password", "query", "get-plan", "resend-status", "resend-save", "resend-clear", "resend-test", "resend-verify", "mail-send", "mail-list", "mbx-create", "mbx-list", "mbx-delete", "mbx-password", "mbx-login", "mbx-logout", "mbx-messages", "mbx-send", "mail-alias-list", "mail-alias-save", "mail-alias-delete", "mail-logs", "mail-domain-list", "mail-domain-save", "mail-domain-check", "mail-domain-delete", "account-settings", "account-save", "mail-billing", "mail-checkout", "mail-portal", "mbx-settings", "mbx-settings-save", "mbx-recovery", "mbx-forgot", "mbx-reset", "mbx-change-password"]).optional(),
    state: z.string().max(1_500_000).optional(),
    hours: z.number().int().min(1).max(720).optional(),
    filled: z.boolean().optional(),
    config: z.record(z.string().regex(/^[a-z0-9_]{1,40}$/), z.string().max(500)).optional(),
    health: z.boolean().optional(),
    sessionToken: z.string().min(10).max(200).optional(),
  })
  .passthrough();

const hits = new Map<string, number[]>();
function limited(key: string, max = 30) {
  const now = Date.now();
  const arr = (hits.get(key) ?? []).filter((t) => now - t < 60_000);
  arr.push(now);
  hits.set(key, arr);
  return arr.length > max;
}

export const Route = createFileRoute("/api/public/project-fn/$projectId/$name")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS }),
      POST: async ({ request, params }) => {
        const { projectId, name } = params;
        if (!z.string().uuid().safeParse(projectId).success || !(NAMES as readonly string[]).includes(name)) {
          return json({ error: "not_found" }, 404);
        }
        const parsed = body.safeParse(await request.json().catch(() => ({})));
        if (!parsed.success) return json({ error: "invalid_body" }, 400);
        const input = parsed.data;
        if (input.health) return json({ status: "ok", function: name, host: "pellux" });

        const bodySession = projectId === "4cbbd551-5c10-459f-816c-90bfaa1ef40a" && ["app-data", "app-admin", "vibesave-video"].includes(name) ? input.sessionToken ?? "" : "";
        const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "") || bodySession;
        if (name === "mailbox") {
          // Mailbox owners sign in with the mailbox address + password (not a project account).
          const { supabaseAdmin: mdb } = await import("@/integrations/supabase/client.server");
          const mb = await import("@/lib/mailboxes.server");
          const i: any = input;
          const ip = request.headers.get("cf-connecting-ip") ?? "anon";
          if (input.action === "mbx-login") {
            if (limited(`${projectId}:${ip}:mbx-login`, 10)) return json({ error: "Too many tries. Wait a minute." }, 429);
            const r = await mb.mailboxLogin(mdb, projectId, String(i.address ?? ""), String(i.password ?? ""));
            return json(r, r.error ? 401 : 200);
          }
          if (input.action === "mbx-forgot" || input.action === "mbx-reset") {
            if (limited(`${projectId}:${ip}:mbx-recovery`, 5)) return json({ error: "Too many tries. Wait a minute." }, 429);
            const recovery = await import("@/lib/luxmail-account.server");
            try { const r = input.action === "mbx-forgot" ? await recovery.forgotMailbox(mdb, projectId, String(i.address ?? "")) : await recovery.resetMailbox(mdb, projectId, String(i.address ?? ""), String(i.code ?? ""), String(i.password ?? "")); return json(r, "error" in r ? 400 : 200); }
            catch { return json({ error: "Recovery email could not be sent. Try again later." }, 503); }
          }
          const box = await mb.mailboxFromToken(mdb, projectId, token);
          if (!box) return json({ error: "unauthorized" }, 401);
          if (["mbx-settings", "mbx-settings-save", "mbx-recovery", "mbx-change-password"].includes(input.action ?? "")) {
            if (input.action !== "mbx-settings" && limited(`${projectId}:${box.id}:settings`, 10)) return json({ error: "Wait a minute before trying again." }, 429);
            const a = await import("@/lib/luxmail-account.server");
            try {
              const r = input.action === "mbx-recovery" ? await a.configureRecovery(mdb,projectId,box,i) : input.action === "mbx-change-password" ? await a.changeMailboxPassword(mdb,projectId,box,String(i.currentPassword ?? ""),String(i.password ?? "")) : await a.mailSettings(mdb,projectId,box.id,input.action === "mbx-settings-save" ? i.settings : undefined);
              return json(r,"error" in r ? 400 : 200);
            } catch { return json({ error: "Could not complete account update." },503); }
          }
          if (input.action === "mbx-logout") { await mb.mailboxLogout(mdb, box.id); return json({ ok: true }); }
          if (input.action === "mbx-messages") return json({ address: box.address, messages: await mb.mailboxMessages(mdb, box.id) });
          if (input.action === "mbx-send") {
            if (limited(`${projectId}:${box.id}:mbx-send`, 10)) return json({ error: "Too many emails at once. Wait a minute." }, 429);
            const { APP_RESEND_SECRET } = await import("@/lib/app-admin.server");
            const key = ((await (mdb as any).from("project_secrets").select("value").match({ project_id: projectId, name: APP_RESEND_SECRET }).maybeSingle()).data?.value as string | undefined) ?? (projectId === "33ff486c-f5db-46f1-af5f-ffee106d9497" ? process.env["RESEND_API_KEY"] || null : null);
            const r = await mb.mailboxSend(mdb, box, key, String(i.to ?? ""), String(i.subject ?? ""), String(i.text ?? ""));
            return json(r, r.error ? 400 : 200);
          }
          return json({ error: "unknown_action" }, 400);
        }
        if (name === "app-data") {
          // Generic app rows: anonymous callers may only read public tables; access rules live in app-data.server.
          const { supabaseAdmin: adb } = await import("@/integrations/supabase/client.server");
          const ad = await import("@/lib/app-data.server");
          const { getSessionUser: gsu } = await import("@/lib/project-auth.server");
          const acct: any = token ? await gsu(projectId, token).catch(() => null) : null;
          if (token && !acct?.id) return json({ error: "unauthorized" }, 401);
          if (limited(`${projectId}:${acct?.id ?? request.headers.get("cf-connecting-ip") ?? "anon"}:data`, 300)) return json({ error: "rate_limited" }, 429);
          const { data: proj } = await (adb as any).from("projects").select("id").eq("id", projectId).maybeSingle();
          if (!proj) return json({ error: "not_found" }, 404);
          const isAdmin = acct?.id ? await (await import("@/lib/app-admin.server")).checkAppAdmin(adb, projectId, acct.id) : false;
          if (input.action === "whoami") {
            if (acct?.id) await ad.ensureProfile(adb, projectId, acct);
            return json({ isAdmin, user: acct ?? null });
          }
          const q = (input as any).query;
          if (!q || typeof q !== "object" || !["select", "insert", "upsert", "update", "delete"].includes(q.op) || typeof q.table !== "string") return json({ error: "invalid_body" }, 400);
          const r: any = await ad.runAppQuery(adb, projectId, { accountId: acct?.id ?? null, isAdmin }, q);
          if (r.error) return json({ error: r.error }, r.status ?? 400);
          if (q.op !== "select") {
            const { broadcastAppChange } = await import("@/lib/project-realtime.server");
            await broadcastAppChange(projectId, ad.realTable(q.table), q.op);
          }
          return json({ data: r.data, count: r.count ?? null });
        }
        if (name === "app-db") {
          // The app's own isolated database; per-table access rules live in app_db_rules (see app-db-client.server).
          const { supabaseAdmin: adb } = await import("@/integrations/supabase/client.server");
          const { getSessionUser: gsu } = await import("@/lib/project-auth.server");
          const acct: any = token ? await gsu(projectId, token).catch(() => null) : null;
          if (token && !acct?.id) return json({ error: "unauthorized" }, 401);
          if (limited(`${projectId}:${acct?.id ?? request.headers.get("cf-connecting-ip") ?? "anon"}:db`, 300)) return json({ error: "rate_limited" }, 429);
          const { data: has } = await (adb as any).from("app_databases").select("project_id").eq("project_id", projectId).maybeSingle();
          if (!has) return json({ error: "not_found" }, 404);
          const isAdmin = acct?.id ? await (await import("@/lib/app-admin.server")).checkAppAdmin(adb, projectId, acct.id) : false;
          const { runAppDbQuery } = await import("@/lib/app-db-client.server");
          const r: any = await runAppDbQuery(adb, projectId, { accountId: acct?.id ?? null, isAdmin }, (input as any).query);
          if (r.error) return json({ error: r.error }, r.status ?? 400);
          return json({ data: r.data, count: r.count });
        }
        if (name === "send-email") {
          // Apps send plain emails from Pellux's sender. Every account, including the owner, may only email its own verified address.
          const mail = z.object({ to: z.string().trim().max(254), subject: z.string().trim().min(1).max(150), message: z.string().trim().min(1).max(5000) }).safeParse(input);
          if (!mail.success) return json({ error: "invalid_body" }, 400);
          if (!token) return json({ error: "unauthorized" }, 401);
          const { getSessionUser: gsu2 } = await import("@/lib/project-auth.server");
          const acct: any = await gsu2(projectId, token).catch(() => null);
          if (!acct?.id) return json({ error: "unauthorized" }, 401);
          const rules = await import("@/lib/project-email");
          if (limited(`${projectId}:${acct.id}:mail`, rules.EMAIL_PER_MINUTE)) return json({ error: "rate_limited" }, 429);
          const { supabaseAdmin: mdb } = await import("@/integrations/supabase/client.server");
          // Only a proven mailbox counts: a code-confirmed address or one vouched for by Google/Apple sign-in.
          const { data: own } = await (mdb as any).from("project_accounts").select("email_verified, provider").eq("id", acct.id).eq("project_id", projectId).maybeSingle();
          const ownVerified = own?.email_verified === true || own?.provider === "google" || own?.provider === "apple";
          if (!ownVerified) return json({ error: "email_not_verified" }, 403);
          const allowed = rules.emailAllowed(mail.data.to, acct.email, false);
          if (!allowed.ok) return json({ error: allowed.error }, 403);
          const since = new Date(Date.now() - 86_400_000).toISOString();
          const { count } = await (mdb as any).from("project_app_rows").select("id", { count: "exact", head: true }).eq("project_id", projectId).eq("tbl", rules.EMAIL_LOG_TABLE).gte("created_at", since);
          if (!rules.underDailyCap(count ?? 0)) return json({ error: "daily_limit_reached" }, 429);
          const { data: proj } = await (mdb as any).from("projects").select("name, email_domain, email_domain_verified").eq("id", projectId).maybeSingle();
          if (!proj) return json({ error: "not_found" }, 404);
          let status = "sent";
          try {
            const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
            const res = await sendTemplateEmail("project-message", mail.data.to, { templateData: { subject: mail.data.subject, message: mail.data.message, appName: proj.name }, fromName: proj.name, fromAddress: (await import("@/lib/project-email-domain.server")).projectFromAddress(proj) ?? undefined });
            if (!res.sent) status = res.reason;
          } catch (e: any) {
            status = e?.code ?? "send_failed";
          }
          const now = new Date().toISOString();
          await (mdb as any).from("project_app_rows").insert({ project_id: projectId, tbl: rules.EMAIL_LOG_TABLE, owner: acct.id, data: { to: mail.data.to, subject: mail.data.subject, status, created_at: now } });
          if (status !== "sent") return json({ ok: false, error: status }, 503);
          return json({ ok: true });
        }
        if (name === "vibesave-banner-event") {
          if (projectId !== "4cbbd551-5c10-459f-816c-90bfaa1ef40a") return json({ error: "not_found" }, 404);
          if (limited(`${projectId}:${request.headers.get("cf-connecting-ip") ?? "anon"}:banner`, 60)) return json({ error: "rate_limited" }, 429);
          const ev = await import("@/lib/vibesave-banner-events.server");
          const event = ev.bannerEventSchema.safeParse(input);
          if (!event.success) return json({ error: "invalid_body" }, 400);
          const { supabaseAdmin: bdb } = await import("@/integrations/supabase/client.server");
          const { data: saved } = await (bdb as any).from("project_files").select("content").match({ project_id: projectId, path: "src/lib/adNetworks.ts" }).maybeSingle();
          const networks = (await import("@/lib/vibesave-ads")).parseAdNetworksSource(saved?.content ?? "");
          const e = event.data, network = networks.find(n => n.id === e.bannerId);
          if (!network || !ev.isTrackedBanner(network, e.placement)) return json({ error: "invalid_banner" }, 400);
          // Anonymous telemetry is untrusted, bounded and never exposes stored counts.
          const result = await ev.recordBannerEvent(bdb, { ...e, device: e.device ?? ev.detectBannerDevice(request.headers.get("user-agent") ?? "") });
          return json({ ok: !result.error }, result.error ? 503 : 200);
        }
        if (name === "vibesave-install-event") {
          // Anonymous install analytics for VibeSave; event + browser name only, limited per IP.
          if (projectId !== "4cbbd551-5c10-459f-816c-90bfaa1ef40a") return json({ error: "not_found" }, 404);
          if (limited(`${projectId}:${request.headers.get("cf-connecting-ip") ?? "anon"}:install`, 30)) return json({ ok: false }, 429);
          const ev = await import("@/lib/vibesave-install-events.server");
          const row = ev.cleanInstallEvent(input as Record<string, unknown>);
          if (!row) return json({ error: "invalid_body" }, 400);
          const { supabaseAdmin: idb } = await import("@/integrations/supabase/client.server");
          await (idb as any).from("vibesave_install_events").insert(row);
          return json({ ok: true });
        }
        if (name === "vibesave-video" && !token) {
          // VibeSave lets visitors look up videos without an account; limited per IP.
          if (projectId !== "4cbbd551-5c10-459f-816c-90bfaa1ef40a") return json({ error: "not_found" }, 404);
          if (limited(`${projectId}:${request.headers.get("cf-connecting-ip") ?? "anon"}:video`, 20)) return json({ error: "Too many lookups. Wait a minute and try again." }, 429);
          const { runVibesaveLookup } = await import("@/lib/vibesave-lookup.server");
          const r = await runVibesaveLookup(input["url"], false);
          return json(r.body, r.status);
        }
        if (!token) return json({ error: "unauthorized" }, 401);
        const { getSessionUser } = await import("@/lib/project-auth.server");
        const user = await getSessionUser(projectId, token).catch(() => null);
        if (!user?.id) return json({ error: "unauthorized" }, 401);
        if (limited(`${projectId}:${user.id}`)) return json({ error: "rate_limited" }, 429);

        if (name === "vibesave-video") {
          if (projectId !== "4cbbd551-5c10-459f-816c-90bfaa1ef40a") return json({ error: "not_found" }, 404);
          const { runVibesaveLookup } = await import("@/lib/vibesave-lookup.server");
          const r = await runVibesaveLookup(input["url"], true);
          return json(r.body, r.status);
        }

        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const lb = await import("@/lib/lbank.server");
        const scope = { project_id: projectId, account_id: user.id as string };

        const loadCfg = async () => {
          const { data, error } = await (db as any).from("project_fn_config").select("config_key, config_value").match(scope);
          if (error) throw error;
          const cfg: any = {};
          (data ?? []).forEach((r: any) => (cfg[r.config_key] = r.config_value));
          if (["bot-control", "bot-tick", "lbank-balance"].includes(name)) {
            const { initializeTradingRange } = await import("@/lib/bot-tick.server");
            return initializeTradingRange(db, scope, cfg);
          }
          return cfg;
        };
        const setCfg = async (vals: Record<string, string>) => {
          const rows = Object.entries(vals).map(([config_key, config_value]) => ({ ...scope, config_key, config_value, updated_at: new Date().toISOString() }));
          if (rows.length) {
            const { error } = await (db as any).from("project_fn_config").upsert(rows, { onConflict: "project_id,account_id,config_key" });
            if (error) throw error;
          }
        };
        if (name === "app-admin") {
          const { checkAppAdmin, PUBLIC_PAYMENT_FIELDS, cleanPaymentSettings, checkNewPassword } = await import("@/lib/app-admin.server");
          const isAdmin = await checkAppAdmin(db, projectId, user.id as string);
          if (input.action === "whoami") return json({ isAdmin });
          if (["account-settings", "account-save"].includes(input.action ?? "")) {
            const { mailSettings } = await import("@/lib/luxmail-account.server");
            try { return json(await mailSettings(db,projectId,user.id,input.action === "account-save" ? input["settings"] : undefined)); } catch { return json({ error: "Could not save account settings." },503); }
          }
          if (["mail-billing", "mail-checkout", "mail-portal"].includes(input.action ?? "")) {
            const billing = await import("@/lib/luxmail-billing.server");
            if (projectId !== billing.LUXMAIL_PROJECT) return json({ error: "not_found" },404);
            try {
              const r = input.action === "mail-checkout" ? await billing.checkoutMail(db,{ id:user.id,email:String(user.email) }) : input.action === "mail-portal" ? await billing.billingPortal(db,user.id) : await billing.billingStatus(db,user.id);
              return json(r,"error" in r ? 400 : 200);
            } catch { return json({ error: "Stripe is unavailable or not configured." },503); }
          }
          // Project-wide settings are stored under the project id as the account key.
          const payKey = { project_id: projectId, account_id: projectId, config_key: "payment_settings" };
          if (input.action === "get-plan") {
            const { PUBLIC_PLAN_FIELDS } = await import("@/lib/app-admin.server");
            const { data } = await (db as any).from("project_fn_config").select("config_value").match(payKey).maybeSingle();
            let raw: unknown = {};
            try { raw = data?.config_value ? JSON.parse(data.config_value) : {}; } catch {}
            const all = cleanPaymentSettings(raw).settings;
            const plan: Record<string, string> = {};
            for (const f of PUBLIC_PLAN_FIELDS) if (all[f]) plan[f] = all[f];
            return json({ plan });
          }
          // Any signed-in account may add its own sending domains; non-admins are scoped to their account id.
          if (!isAdmin && ["mail-domain-list", "mail-domain-save", "mail-domain-check", "mail-domain-delete"].includes(input.action ?? "")) {
            const { APP_RESEND_SECRET } = await import("@/lib/app-admin.server");
            const key = ((await (db as any).from("project_secrets").select("value").match({ project_id: projectId, name: APP_RESEND_SECRET }).maybeSingle()).data?.value as string | undefined) ?? (projectId === "33ff486c-f5db-46f1-af5f-ffee106d9497" ? process.env["RESEND_API_KEY"] || null : null);
            const { manageUserDomains } = await import("@/lib/luxmail-management.server");
            const result = await manageUserDomains(db, projectId, user.id as string, input.action ?? "", input, key);
            return json(result, "error" in result ? 400 : 200);
          }
          if (!isAdmin) return json({ error: "forbidden" }, 403);
          if (input.action === "install-get" || input.action === "install-save") {
            const { manageVibeSaveInstall } = await import("@/lib/vibesave-install.server");
            const result = await manageVibeSaveInstall(db, projectId, isAdmin, input);
            return json(result, "status" in result ? result.status : 200);
          }
          if (input.action === "pages-get" || input.action === "pages-save") {
            const { manageVibeSavePages } = await import("@/lib/vibesave-pages.server");
            const result = await manageVibeSavePages(db, projectId, isAdmin, input);
            return json(result, "status" in result ? result.status : 200);
          }
          if (input.action === "adsense-readiness") {
            const { vibeSaveAdsenseReadiness } = await import("@/lib/vibesave-adsense-readiness.server");
            const result = await vibeSaveAdsenseReadiness(db, projectId, isAdmin, input);
            return json(result, "status" in result ? result.status : 200);
          }
          if (input.action === "visits") {
            const { publishedVisitSummary } = await import("@/lib/published-visits.server");
            return json(await publishedVisitSummary(db, projectId, Number(input["days"]) || 30));
          }
          if (["mail-alias-list", "mail-alias-save", "mail-alias-delete", "mail-logs", "mail-domain-list", "mail-domain-save", "mail-domain-check", "mail-domain-delete"].includes(input.action ?? "")) {
            const { APP_RESEND_SECRET } = await import("@/lib/app-admin.server");
            const key = ((await (db as any).from("project_secrets").select("value").match({ project_id: projectId, name: APP_RESEND_SECRET }).maybeSingle()).data?.value as string | undefined) ?? (projectId === "33ff486c-f5db-46f1-af5f-ffee106d9497" ? process.env["RESEND_API_KEY"] || null : null);
            const { manageMail } = await import("@/lib/luxmail-management.server");
            const result = await manageMail(db, projectId, input.action ?? "", input, key);
            return json(result, "error" in result ? 400 : 200);
          }
          if (input.action?.startsWith("mbx-")) {
            const mb = await import("@/lib/mailboxes.server");
            const i: any = input;
            if (input.action === "mbx-list") return json({ mailboxes: await mb.listMailboxes(db, projectId) });
            if (input.action === "mbx-create") { const r = await mb.createMailbox(db, projectId, String(i.address ?? ""), String(i.password ?? ""), Number(i.quota ?? 5)); return json(r, r.error ? 400 : 200); }
            if (input.action === "mbx-delete") { await mb.deleteMailbox(db, projectId, String(i.id ?? "")); return json({ ok: true }); }
            if (input.action === "mbx-password") { const r = await mb.setMailboxPassword(db, projectId, String(i.id ?? ""), String(i.password ?? "")); return json(r, r.error ? 400 : 200); }
            return json({ error: "unknown_action" }, 400);
          }
          if (input.action === "mail-send" || input.action === "mail-list") {
            // Admin-only real sending through the project's Resend key; sent copies kept project-wide (max 100).
            const { APP_RESEND_SECRET } = await import("@/lib/app-admin.server");
            const boxKey = { project_id: projectId, account_id: projectId, config_key: "mail_outbox" };
            const { data: row } = await (db as any).from("project_fn_config").select("config_value").match(boxKey).maybeSingle();
            let box: any[] = [];
            try { box = row?.config_value ? JSON.parse(row.config_value) : []; } catch {}
            if (!Array.isArray(box)) box = [];
            if (input.action === "mail-list") {
              const { data: inRow } = await (db as any).from("project_fn_config").select("config_value").match({ ...boxKey, config_key: "mail_inbox" }).maybeSingle();
              let received: any[] = [];
              try { received = inRow?.config_value ? JSON.parse(inRow.config_value) : []; } catch {}
              return json({ messages: box, received: Array.isArray(received) ? received : [] });
            }
            const i: any = input;
            const to = String(i.to ?? "").trim(), subject = String(i.subject ?? "").trim().slice(0, 200), text = String(i.text ?? "").slice(0, 20000);
            const local = String(i.fromLocal ?? "noreply").trim().toLowerCase();
            if (to.length > 254 || !/^[^\s@<>,]+@[^\s@<>,.]+(?:\.[^\s@<>,.]+)+$/.test(to)) return json({ error: "Enter a valid recipient address." }, 400);
            if (!/^[a-z0-9._-]{1,64}$/.test(local)) return json({ error: "Enter a valid sender name, like noreply." }, 400);
            if (!subject || !text.trim()) return json({ error: "Add a subject and a message." }, 400);
            const sk = { project_id: projectId, name: APP_RESEND_SECRET };
            const key = ((await (db as any).from("project_secrets").select("value").match(sk).maybeSingle()).data?.value as string | undefined) ?? (projectId === "33ff486c-f5db-46f1-af5f-ffee106d9497" ? process.env["RESEND_API_KEY"] || null : null);
            if (!key) return json({ error: "Email sending isn't set up. Save a Resend key in Admin Panel first." }, 400);
            if (limited(`${projectId}:mail-send`, 10)) return json({ error: "Too many emails at once. Wait a minute and try again." }, 429);
            // Persistent daily cap per project (counted from saved sent copies) so the sender can't be used for bulk mail.
            const dayAgo = Date.now() - 86_400_000;
            if (box.filter((m: any) => Date.parse(m?.sentAt ?? "") > dayAgo).length >= 50) return json({ error: "Daily sending limit reached (50 emails). Try again tomorrow." }, 429);
            const from = `${local}@pelluxai.com`;
            // Replies land on the Resend-received inbox domain so they show up under Received.
            const replyTo = `${local}@inbox.pelluxai.com`;
            const {domainRecords}=await import("@/lib/luxmail-management.server");
            const {signingReady,saveDelivery}=await import("@/lib/luxmail-delivery.server");
            if(!signingReady(await domainRecords("pelluxai.com",key)))return json({error:"Sender signing is not ready. Publish and verify every SPF/DKIM record in Domains."},400);
            const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ from, to: [to], subject, text, reply_to: [replyTo] }) }).catch(() => null);
            if (!r || !r.ok) {
              const err = r && (r.status === 401 || r.status === 403) ? "Resend refused this email. Make sure pelluxai.com is verified in Resend." : "The email couldn't be sent right now. Try again shortly.";
              return json({ error: err }, 400);
            }
            const accepted:any=await r.json();
            const providerId=String(accepted.id??"");
            const msg = { id: crypto.randomUUID(), providerId, from, replyTo, to, subject, text: text.slice(0, 2000), sentAt: new Date().toISOString(), status: "accepted" };
            await saveDelivery(db,projectId,providerId,{from,to,subject,at:msg.sentAt,status:"accepted"});
            box = [msg, ...box].slice(0, 100);
            await (db as any).from("project_fn_config").upsert({ ...boxKey, config_value: JSON.stringify(box), updated_at: new Date().toISOString() }, { onConflict: "project_id,account_id,config_key" });
            return json({ ok: true, message: msg });
          }
          if (input.action?.startsWith("resend-")) {
            const { APP_RESEND_SECRET, checkResendKey, maskKey } = await import("@/lib/app-admin.server");
            const sk = { project_id: projectId, name: APP_RESEND_SECRET };
            // LuxMail (owner's own project) falls back to the platform RESEND_API_KEY; other projects must save their own.
            const load = async () => ((await (db as any).from("project_secrets").select("value").match(sk).maybeSingle()).data?.value as string | undefined) ?? (projectId === "33ff486c-f5db-46f1-af5f-ffee106d9497" ? process.env["RESEND_API_KEY"] || null : null);
            if (input.action === "resend-save") {
              const key = String((input as any).apiKey ?? "").trim();
              const bad = checkResendKey(key);
              if (bad) return json({ error: bad }, 400);
              const { error } = await (db as any).from("project_secrets").upsert({ ...sk, value: key, updated_at: new Date().toISOString() }, { onConflict: "project_id,name" });
              if (error) return json({ error: "internal_error" }, 500);
              return json({ connected: true, preview: maskKey(key) });
            }
            if (input.action === "resend-clear") {
              await (db as any).from("project_secrets").delete().match(sk);
              return json({ connected: false });
            }
            const key = await load();
            if (input.action === "resend-status") return json({ connected: Boolean(key), preview: key ? maskKey(key) : null });
            if (input.action === "resend-verify") {
              // Read-only check: lists the account's domains, sends nothing.
              if (!key) return json({ configured: false, keyValid: false, domains: [], message: "No Resend API key is saved." });
              if (limited(`${projectId}:resend-verify`, 10)) return json({ error: "rate_limited" }, 429);
              const r = await fetch("https://api.resend.com/domains", { headers: { Authorization: `Bearer ${key}` } }).catch(() => null);
              if (!r) return json({ configured: false, keyValid: null, domains: [], message: "Couldn't reach Resend right now. Try again shortly." });
              if (r.status === 401 || r.status === 403) {
                const body: any = await r.json().catch(() => ({}));
                if (r.status === 401 || !/restricted|sending/i.test(String(body?.message ?? ""))) return json({ configured: false, keyValid: false, domains: [], message: "Resend rejected this key. Save a new key from resend.com → API Keys." });
                return json({ configured: null, keyValid: true, sendingOnly: true, domains: [], message: "Key is valid but limited to sending, so domains can't be listed. Use 'Send test email to me' to confirm delivery." });
              }
              if (!r.ok) return json({ configured: false, keyValid: null, domains: [], message: "Resend couldn't be checked right now." });
              const body: any = await r.json().catch(() => ({}));
              const domains = (Array.isArray(body?.data) ? body.data : []).slice(0, 50).map((d: any) => ({ name: String(d?.name ?? ""), status: String(d?.status ?? "unknown") }));
              const verified = domains.filter((d: any) => d.status === "verified");
              return json({ configured: verified.length > 0, keyValid: true, domains, message: verified.length ? `Email delivery is configured. Verified sender domain: ${verified.map((d: any) => d.name).join(", ")}.` : domains.length ? "Key works, but no sender domain is verified yet. Finish the DNS records in Resend." : "Key works, but no sender domain is added in Resend. You can only send test emails from onboarding@resend.dev to your own Resend address." });
            }
            // resend-test: one email to the admin's own verified address only.
            if (!key) return json({ error: "Save a Resend API key first." }, 400);
            if (limited(`${projectId}:resend-test`, 5)) return json({ error: "rate_limited" }, 429);
            const { data: me } = await (db as any).from("project_accounts").select("email").eq("id", user.id).maybeSingle();
            const from = String((input as any).from ?? "").trim() || "onboarding@resend.dev";
            if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(from) || from.length > 254) return json({ error: "Enter a valid sender address." }, 400);
            const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ from, to: [me?.email], subject: "Resend is connected", text: "This test email confirms your Resend key works with your app." }) });
            if (r.ok) return json({ ok: true, to: me?.email });
            const msg = r.status === 401 || r.status === 403 ? "Resend rejected the key or sender. Check the key and use a sender on a domain you verified in Resend." : "Resend couldn't send the test email right now.";
            return json({ error: msg }, 400);
          }
          if (input.action === "socials-get" || input.action === "socials-save") {
            // Owner-only social links, written as a small source file the app imports, so visitors read them without any request.
            const path = "src/lib/socials.ts";
            const { data: ex } = await (db as any).from("project_files").select("id, content").match({ project_id: projectId, path }).maybeSingle();
            const parse = (c: string) => { try { return JSON.parse(c.replace(/^[\s\S]*?export default /, "").replace(/;\s*$/, "")); } catch { return []; } };
            if (input.action === "socials-get") return json({ links: ex ? parse(ex.content) : [] });
            const allowed = ["instagram", "tiktok", "x", "youtube", "facebook", "telegram", "whatsapp", "website"];
            const raw = Array.isArray((input as any).links) ? (input as any).links.slice(0, 12) : null;
            if (!raw) return json({ error: "invalid_body" }, 400);
            const links: { platform: string; url: string }[] = [];
            for (const l of raw) {
              const platform = String(l?.platform ?? ""), url = String(l?.url ?? "").trim();
              if (!url) continue;
              if (!allowed.includes(platform)) return json({ error: "Unknown platform." }, 400);
              let u: URL; try { u = new URL(url); } catch { return json({ error: `Not a valid link: ${url.slice(0, 80)}` }, 400); }
              if (u.protocol !== "https:" || url.length > 300) return json({ error: "Links must start with https:// and be under 300 characters." }, 400);
              links.push({ platform, url: u.toString() });
            }
            const content = `// Saved from the Admin panel.\nexport default ${JSON.stringify(links, null, 2)};\n`;
            const { data: owner } = await (db as any).from("projects").select("user_id").eq("id", projectId).maybeSingle();
            const { error } = ex ? await (db as any).from("project_files").update({ content, updated_at: new Date().toISOString() }).eq("id", ex.id) : await (db as any).from("project_files").insert({ project_id: projectId, user_id: owner?.user_id, path, content });
            if (error) return json({ error: "Could not save links." }, 500);
            return json({ ok: true, links });
          }
          if (input.action === "apps-get" || input.action === "apps-save") {
            // Owner-only list of extra downloader apps (name, https link, logo), saved as a source file the app imports.
            const path = "src/lib/downloadApps.ts";
            const { data: ex } = await (db as any).from("project_files").select("id, content").match({ project_id: projectId, path }).maybeSingle();
            const parse = (c: string) => { try { return JSON.parse(c.replace(/^[\s\S]*?export default /, "").replace(/;\s*$/, "")); } catch { return []; } };
            if (input.action === "apps-get") return json({ apps: ex ? parse(ex.content) : [] });
            const raw = Array.isArray((input as any).apps) ? (input as any).apps.slice(0, 20) : null;
            if (!raw) return json({ error: "invalid_body" }, 400);
            const apps: { name: string; url: string; logo: string }[] = [];
            for (const a of raw) {
              const name = String(a?.name ?? "").trim().slice(0, 60), url = String(a?.url ?? "").trim(), logo = String(a?.logo ?? "").trim();
              if (!name && !url) continue;
              if (!name) return json({ error: "Each app needs a name." }, 400);
              let u: URL; try { u = new URL(url); } catch { return json({ error: `Not a valid link for ${name}.` }, 400); }
              if (u.protocol !== "https:" || url.length > 300) return json({ error: "Links must start with https:// and be under 300 characters." }, 400);
              const okLogo = !logo || (/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(logo) && logo.length <= 200_000) || (/^https:\/\/[^\s"'<>]+$/.test(logo) && logo.length <= 500);
              if (!okLogo) return json({ error: `The logo for ${name} must be a PNG, JPG, WEBP or GIF under 150 KB.` }, 400);
              apps.push({ name, url: u.toString(), logo });
            }
            const content = `// Saved from the Admin panel.\nexport default ${JSON.stringify(apps, null, 2)};\n`;
            const { data: owner } = await (db as any).from("projects").select("user_id").eq("id", projectId).maybeSingle();
            const { error } = ex ? await (db as any).from("project_files").update({ content, updated_at: new Date().toISOString() }).eq("id", ex.id) : await (db as any).from("project_files").insert({ project_id: projectId, user_id: owner?.user_id, path, content });
            if (error) return json({ error: "Could not save apps." }, 500);
            return json({ ok: true, apps });
          }
          if (input.action?.startsWith("tags-")) {
            // Owner-only network code, placements, verification and root text files.
            const ct = await import("@/lib/project-custom-tags");
            const adConfig = await import("@/lib/vibesave-ads");
            const i: any = input;
            const files = (db as any).from("project_files");
            const { data: home } = await (db as any).from("project_files").select("id, content").match({ project_id: projectId, path: "index.html" }).maybeSingle();
            if (!home) return json({ error: "This app has no home page file." }, 400);
            const [{ data: savedNetworks }, { data: savedAdsTxt }] = await Promise.all([
              (db as any).from("project_files").select("id, content").match({ project_id: projectId, path: "src/lib/adNetworks.ts" }).maybeSingle(),
              (db as any).from("project_files").select("id, content").match({ project_id: projectId, path: "ads.txt" }).maybeSingle(),
            ]);
            const txt = async () => ((await (db as any).from("project_files").select("path").eq("project_id", projectId).like("path", "%.txt")).data ?? []).map((r: any) => r.path).filter((x: string) => !x.includes("/"));
            const verification = ct.readCustomTags(home.content, "verification");
            const legacyAds = ct.readCustomTags(home.content, "ads");
            const networks = savedNetworks ? adConfig.parseAdNetworksSource(savedNetworks.content) : adConfig.legacyAdNetworks(verification, legacyAds);
            const otherVerification = adConfig.verificationOutsideNetworks(verification, networks);
            const adsTxt = String(savedAdsTxt?.content ?? "");
            try {
              if (input.action === "tags-stats") {
                if (projectId !== "4cbbd551-5c10-459f-816c-90bfaa1ef40a") return json({ error: "not_found" }, 404);
                return json(await (await import("@/lib/vibesave-banner-events.server")).bannerStats(db, networks, Number(i.days) || 30));
              }
              if (input.action === "tags-get") {
                return json({ verification: otherVerification, ads: legacyAds, files: await txt(), networks, adsTxt, checks: adConfig.checkAdConfiguration({ networks, verification, adsTxt }) });
              }
              if (input.action === "tags-check") {
                if (limited(`${projectId}:${user.id}:ad-url-check`, 12)) return json({ error: "Too many ad checks. Wait a minute and try again." }, 429);
                const draft = adConfig.normalizeAdNetworks(i.networks);
                const combined = adConfig.combineVerificationTags(String(i.verification ?? ""), draft);
                const online = await import("@/lib/vibesave-ad-urls.server");
                return json(await online.checkAdConfigurationOnlineDetailed({ networks: draft, verification: combined, adsTxt: String(i.adsTxt ?? ""), pageUrl: i.pageUrl }));
              }
              if (input.action === "tags-networks-save") {
                if (limited(`${projectId}:${user.id}:ad-url-check`, 12)) return json({ error: "Too many ad checks. Wait a minute and try again." }, 429);
                const online = await import("@/lib/vibesave-ad-urls.server");
                // Only cards the owner changed can stop a save, so one stale card never blocks edits to the others.
                const { networks: nextNetworks, otherVerification: nextOtherVerification, verification: combined, checks, blocker } = await online.prepareAdNetworkSave(networks, { networks: i.networks, verification: i.verification, adsTxt: typeof i.adsTxt === "string" ? i.adsTxt : adsTxt, pageUrl: i.pageUrl });
                if (blocker) return json({ error: `${blocker.network}: ${blocker.message} Nothing was saved.`, checks }, 422);
                let html = ct.updateCustomTags(home.content, "verification", combined);
                // Network snippets now run through AdPlacements, never as duplicate global scripts.
                html = ct.updateCustomTags(html, "ads", "");
                const { error: homeError } = await (db as any).from("project_files").update({ content: html, updated_at: new Date().toISOString() }).eq("id", home.id);
                if (homeError) return json({ error: "Could not save the home page tags." }, 500);
                const content = adConfig.serializeAdNetworks(nextNetworks);
                const { data: owner } = await (db as any).from("projects").select("user_id").eq("id", projectId).maybeSingle();
                const { error: networkError } = savedNetworks
                  ? await (db as any).from("project_files").update({ content, updated_at: new Date().toISOString() }).eq("id", savedNetworks.id)
                  : await files.insert({ project_id: projectId, user_id: owner?.user_id, path: "src/lib/adNetworks.ts", content });
                if (networkError) return json({ error: "Could not save ad networks." }, 500);
                let nextAdsTxt = adsTxt;
                if (typeof i.adsTxt === "string") {
                  nextAdsTxt = i.adsTxt;
                  ct.validateRootTextFile("ads.txt", nextAdsTxt);
                  const { error: adsTxtError } = savedAdsTxt
                    ? await (db as any).from("project_files").update({ content: nextAdsTxt, updated_at: new Date().toISOString() }).eq("id", savedAdsTxt.id)
                    : await files.insert({ project_id: projectId, user_id: owner?.user_id, path: "ads.txt", content: nextAdsTxt });
                  if (adsTxtError) return json({ error: "Could not save ads.txt." }, 500);
                }
                return json({ ok: true, networks: nextNetworks, verification: nextOtherVerification.trim(), ads: "", adsTxt: nextAdsTxt, files: await txt(), checks });
              }
              if (input.action === "tags-save") {
                const section = i.section === "ads" ? "ads" : "verification";
                const html = ct.updateCustomTags(home.content, section, String(i.content ?? ""));
                const { error } = await (db as any).from("project_files").update({ content: html, updated_at: new Date().toISOString() }).eq("id", home.id);
                if (error) return json({ error: "Could not save." }, 500);
                return json({ ok: true });
              }
              if (input.action === "tags-file") {
                const fname = String(i.name ?? "").trim(), content = String(i.content ?? "");
                ct.validateRootTextFile(fname, content);
                const { data: ex } = await (db as any).from("project_files").select("id").match({ project_id: projectId, path: fname }).maybeSingle();
                const { data: owner } = await (db as any).from("projects").select("user_id").eq("id", projectId).maybeSingle();
                const { error } = ex ? await (db as any).from("project_files").update({ content, updated_at: new Date().toISOString() }).eq("id", ex.id) : await files.insert({ project_id: projectId, user_id: owner?.user_id, path: fname, content });
                if (error) return json({ error: "Could not save the file." }, 500);
                return json({ ok: true, files: await txt() });
              }
            } catch (e) { return json({ error: e instanceof Error ? e.message : "Could not save." }, 400); }
            return json({ error: "unknown_action" }, 400);
          }
          if (input.action === "list-users") {
            const { data } = await (db as any).from("project_accounts").select("email, phone, display_name, provider, created_at, last_sign_in_at, email_verified").eq("project_id", projectId).order("created_at", { ascending: false }).limit(500);
            return json({ users: data ?? [] });
          }
          if (input.action === "set-password") {
            const email = (input as any).email, password = (input as any).password;
            const bad = checkNewPassword(email, password);
            if (bad) return json({ error: bad }, 400);
            const { data: acct } = await (db as any).from("project_accounts").select("id").eq("project_id", projectId).ilike("email", String(email).trim().replace(/[\\%_]/g, (c: string) => "\\" + c)).maybeSingle();
            if (!acct) return json({ error: "No account with that email." }, 404);
            const { hashPassword } = await import("@/lib/project-auth.server");
            const { error } = await (db as any).from("project_accounts").update({ password_hash: await hashPassword(password) }).eq("id", acct.id);
            if (error) return json({ error: "internal_error" }, 500);
            // Sign the account out everywhere so the old password's sessions stop working.
            await (db as any).from("project_sessions").delete().eq("account_id", acct.id);
            return json({ ok: true });
          }
          if (input.action === "get-payments") {
            const { data } = await (db as any).from("project_fn_config").select("config_value").match(payKey).maybeSingle();
            let settings: unknown = {};
            try { settings = data?.config_value ? JSON.parse(data.config_value) : {}; } catch {}
            return json({ settings: cleanPaymentSettings(settings).settings, fields: PUBLIC_PAYMENT_FIELDS });
          }
          if (input.action === "set-payments") {
            const r = cleanPaymentSettings((input as any).settings);
            if (r.rejected.length) return json({ error: "Secret keys can't be saved here. Only public keys and bank details are allowed.", rejected: r.rejected }, 400);
            const { error } = await (db as any).from("project_fn_config").upsert({ ...payKey, config_value: JSON.stringify(r.settings), updated_at: new Date().toISOString() }, { onConflict: "project_id,account_id,config_key" });
            if (error) return json({ error: "internal_error" }, 500);
            return json({ ok: true, settings: r.settings });
          }
          return json({ error: "invalid_body" }, 400);
        }
        if (name === "mail-store") {
          // Per-account app data blob (mailboxes, hashed passwords, messages) synced across devices.
          const key = { ...scope, config_key: "mail_state" };
          if (input.action === "set-state") {
            if (typeof input.state !== "string") return json({ error: "invalid_body" }, 400);
            try { JSON.parse(input.state); } catch { return json({ error: "invalid_body" }, 400); }
            const { error } = await (db as any).from("project_fn_config").upsert({ ...key, config_value: input.state, updated_at: new Date().toISOString() }, { onConflict: "project_id,account_id,config_key" });
            if (error) return json({ error: "internal_error" }, 500);
            return json({ ok: true });
          }
          const { data } = await (db as any).from("project_fn_config").select("config_value, updated_at").match(key).maybeSingle();
          return json({ state: data?.config_value ?? null, updatedAt: data?.updated_at ?? null });
        }

        const balances = async (cfg: any) => {
          const r = await lb.lbankSignedPost("/v2/user_info.do", cfg.lbank_api_key, cfg.lbank_secret_key, {}, lb.proxyFromConfig(cfg));
          if (r?.result === false || r?.error_code) return { error: "lbank_error", code: r?.error_code ?? null };
          const out: Record<string, number> = {};
          for (const [k, v] of Object.entries(r?.data?.free ?? r?.info?.free ?? {})) {
            const n = parseFloat(String(v)) || 0;
            if (n > 0) out[k.toLowerCase()] = n;
          }
          return { balances: out };
        };

        try {
          const cfg = await loadCfg();
          const hasKeys = !!(cfg.lbank_api_key && cfg.lbank_secret_key);
          const symbol = (cfg.symbol || "ghd_usdt").toLowerCase();

          // While the page is connected to the app's own outside service, the Pellux runner can be stopped but never started.
          const { isDelegated, confirmRunnerStopped, DELEGATED_MESSAGE } = await import("@/lib/bot-delegation.server");
          let locked: boolean | undefined;
          const runnerLocked = async () => (locked ??= await isDelegated(db, projectId));

          if (name === "lbank-balance") {
            const [base, quote] = symbol.split("_");
            const price = await lb.lbankPrice(symbol);
            if (!hasKeys) return json({ error: "missing_api_keys", symbol, base, quote, price });
            // A dropped proxy or network call is an answer the card can show, not a server failure.
            const b = await balances(cfg).catch((e: any) => ({ error: `Could not reach LBank: ${String(e?.name === "TimeoutError" ? "request timed out" : e?.message ?? "network error").slice(0, 200)}` }));
            if ("error" in b) return json({ ...b, symbol, price });
            const qty = parseFloat(cfg.qty || cfg.order_size || "0");
            const baseFree = b.balances[base] ?? 0;
            const quoteFree = b.balances[quote] ?? 0;
            return json({
              ok: true, symbol, base, quote, price, qty, baseFree, quoteFree,
              canBuy: !!price && quoteFree >= qty * price, canSell: baseFree >= qty, priceSource: "ticker",
            });
          }

          if (name === "bot-control") {
            const action = input.action ?? "status";
            const bt = await import("@/lib/bot-tick.server");
            // Monitoring trail for the Admin page: connection checks, starts and stops. Never holds keys.
            const logEvent = async (kind: "check" | "start" | "stop", data: Record<string, unknown> = {}) => {
              const { error } = await (db as any).from("project_fn_stats").insert({ ...scope, kind, data });
              if (error) console.error("[project-fn] event log failed", kind);
            };
            const logRunChange = async (next: string | undefined) => {
              if (next !== "true" && next !== "false") return;
              if ((cfg.is_running === "true") === (next === "true")) return;
              await logEvent(next === "true" ? "start" : "stop", { symbol });
            };
            if (action === "status") return json({ running: cfg.is_running === "true", cloudRunner: true, lastCloudTick: cfg.last_cloud_tick ?? null });
            if (action === "get-config") {
              const safe = Object.fromEntries(Object.entries(cfg).filter(([k]) => !SECRET_KEYS.has(k) && !bt.RUNNER_KEYS.has(k)));
              const { data: saved } = await (db as any).from("project_fn_config").select("updated_at").match({ ...scope, config_key: "lbank_api_key" }).maybeSingle();
              // Only a short preview of the key ever leaves the server; the secret is reported as saved or not.
              const keys = { apiKey: bt.keyPreview(cfg.lbank_api_key), secretSaved: !!cfg.lbank_secret_key, savedAt: cfg.lbank_api_key ? saved?.updated_at ?? null : null };
              const { tradingProxyStatus } = await import("@/lib/trading-proxy.server");
              return json({ config: safe, hasKeys, keys, proxy: tradingProxyStatus(cfg), running: cfg.is_running === "true", openOrders: bt.parseTracked(cfg.open_orders).length });
            }
            if (action === "get-stats") {
              const { data, error } = await (db as any).from("project_fn_stats").select("id, created_at, data").match(scope).eq("kind", "tick").order("created_at", { ascending: false }).limit(100);
              if (error) throw error;
              return json({ stats: (data ?? []).map((row: any) => ({ id: row.id, timestamp: row.created_at, position: 0, pnl: 0, spread: 0, status: "tick", buy_price: Number(row.data?.results?.find((r: any) => r.type === "buy")?.price) || null, sell_price: Number(row.data?.results?.find((r: any) => r.type === "sell")?.price) || null })) });
            }
            if (action === "volume-hourly") {
              const hours = Math.max(1, Math.min(720, Number((input as any).hours) || 24));
              if (input.filled === true) {
                const { confirmedBotVolume } = await import("@/lib/bot-volume.server");
                try {
                  const rows = await confirmedBotVolume(db, lb, scope, cfg, bt.parseTracked(cfg.open_orders), hours);
                  return json({ rows: rows.map((r: any) => ({ hour: r.hour, side: r.side, qty: Number(r.qty), notional: Number(r.notional), trade_count: Number(r.trade_count) })), source: "confirmed_lbank_fills" });
                } catch (e) {
                  return json({ error: e instanceof Error ? e.message : "Could not refresh confirmed fills. No orders were changed." }, 503);
                }
              }
              const { data, error } = await (db as any).rpc("project_fn_volume_hourly", {
                _project_id: scope.project_id, _account_id: scope.account_id, _hours: hours, _filled: (input as any).filled === true,
              });
              if (error) throw error;
              return json({ rows: (data ?? []).map((r: any) => ({ hour: r.hour, side: r.side, qty: Number(r.qty), notional: Number(r.notional), trade_count: Number(r.trade_count) })) });
            }
            if (action === "flow-stats") {
              const hours = Math.max(1, Math.min(720, Number((input as any).hours) || 24));
              const { data: summary, error } = await (db as any).rpc("project_fn_flow_summary", { _project_id: scope.project_id, _account_id: scope.account_id, _hours: hours });
              if (error) throw error;
              const since = new Date(Date.now() - hours * 3_600_000).toISOString();
              const base = () => (db as any).from("project_fn_stats").select("id, created_at, kind, data").match(scope).gte("created_at", since).order("created_at", { ascending: false });
              const [ev, rej] = await Promise.all([
                base().in("kind", ["check", "start", "stop", "cleanup"]).limit(20),
                base().eq("kind", "tick").contains("data", { results: [{ ok: false }] }).limit(10),
              ]);
              if (ev.error) throw ev.error;
              if (rej.error) throw rej.error;
              const events = [
                ...(ev.data ?? []).map((r: any) => ({
                  id: r.id, at: r.created_at, kind: r.kind,
                  ok: r.kind === "check" ? r.data?.ok === true : r.kind === "cleanup" ? !(r.data?.cleanup?.failed > 0) : true,
                  detail: r.kind === "check" ? (r.data?.ok === true ? (r.data?.what === "orders" ? "Order listing and cancelling work" : "LBank accepted the key") : String(r.data?.error ?? "LBank refused the key").slice(0, 200))
                    : r.kind === "cleanup" ? `Cancelled ${Number(r.data?.cleanup?.cancelled) || 0}, could not cancel ${Number(r.data?.cleanup?.failed) || 0}` : "",
                })),
                ...(rej.data ?? []).flatMap((r: any) => (Array.isArray(r.data?.results) ? r.data.results : [])
                  .filter((x: any) => x?.type && x.ok === false)
                  .map((x: any, i: number) => ({ id: `${r.id}:${i}`, at: r.created_at, kind: "rejected", ok: false, detail: `${String(x.type)} at ${String(x.price)}: ${String(x.msg || `LBank error ${x.code ?? "unknown"}`).slice(0, 160)}` }))),
              ].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 25);
              return json({ hours, summary: summary ?? {}, events, openOrders: bt.parseTracked(cfg.open_orders).length });
            }
            if (action === "set-order-ranges") {
              const vals = input.config ?? {};
              if (Object.keys(vals).some(k => !bt.ORDER_RANGE_KEYS.has(k)) || [...bt.ORDER_RANGE_KEYS].some(k => vals[k] === undefined)) return json({ error: "Send only the complete order range settings." }, 400);
              const rangeError = bt.validateOrderRanges(vals);
              if (rangeError) return json({ error: rangeError }, 400);
              await setCfg(vals);
              return json({ ok: true });
            }
            if (action === "set-active-trade") {
              const vals = input.config ?? {};
              if (Object.keys(vals).some(k => !bt.ACTIVE_TRADE_KEYS.has(k)) || [...bt.ACTIVE_TRADE_KEYS].some(k => vals[k] === undefined)) return json({ error: "Send only the complete active trade settings." }, 400);
              const activeError = bt.validateActiveTrade(vals);
              if (activeError) return json({ error: activeError }, 400);
              await setCfg(vals);
              return json({ ok: true });
            }
            if (action === "set-config") {
              const vals = Object.fromEntries(Object.entries((input.config ?? {}) as Record<string, string>).filter(([k]) => !bt.CLIENT_LOCKED_KEYS.has(k)));
              if (Object.keys(vals).some(k => bt.ACTIVE_TRADE_KEYS.has(k))) {
                const activeError = bt.validateActiveTrade({ ...cfg, ...vals });
                if (activeError) return json({ error: activeError }, 400);
              }
              if (Object.keys(vals).some(k => bt.ORDER_RANGE_KEYS.has(k))) {
                const rangeError = bt.validateOrderRanges({ ...cfg, ...vals });
                if (rangeError) return json({ error: rangeError }, 400);
              }
              const { PROXY_KEYS, PROXY_FIELD_KEYS, prepareTradingProxy } = await import("@/lib/trading-proxy.server");
              if (Object.keys(vals).some((k) => PROXY_KEYS.has(k) || PROXY_FIELD_KEYS.has(k))) {
                if (vals["is_running"] !== undefined) return json({ error: "Save proxy settings separately from trading controls." }, 400);
                try {
                  const wantsProxy = vals["proxy_enabled"] !== undefined
                    ? vals["proxy_enabled"] === "true"
                    : cfg.proxy_enabled === "true" || !!vals["node_proxy"] || vals["proxy_host"] !== undefined || vals["proxy_port"] !== undefined;
                  Object.assign(vals, prepareTradingProxy(cfg, wantsProxy, vals["proxy_ip"] || vals["node_proxy"] || { host: vals["proxy_host"], port: vals["proxy_port"], user: vals["proxy_user"], pass: vals["proxy_pass"] }));
                } catch (e) { return json({ error: e instanceof Error ? e.message : "Could not save the proxy." }, 400); }
                for (const k of PROXY_FIELD_KEYS) delete vals[k];
              }
              if (vals["is_running"] === "true" && (await runnerLocked())) return json({ error: DELEGATED_MESSAGE }, 409);
              await setCfg(vals);
              await logRunChange(vals["is_running"]);
              return json({ ok: true });
            }
            if (action === "test-keys") {
              if (!hasKeys) return json({ ok: false, error: "No LBank API key and secret are saved yet." });
              if (limited(`${projectId}:${user.id}:test-keys`, 6)) return json({ ok: false, error: "Too many checks. Wait a minute and try again." }, 429);
              try {
                const r = await lb.lbankSignedPost("/v2/user_info.do", cfg.lbank_api_key, cfg.lbank_secret_key, {}, lb.proxyFromConfig(cfg));
                if (r?.result === false || r?.error_code) {
                  const code = r?.error_code ?? null;
                  const msg = String(r?.msg ?? r?.message ?? "").slice(0, 200);
                  const error = `LBank rejected the keys (error ${code ?? "unknown"})${msg ? `: ${msg}` : ""}`;
                  await logEvent("check", { ok: false, code, error });
                  return json({ ok: false, code, error });
                }
                await logEvent("check", { ok: true });
                return json({ ok: true, message: "Connected" });
              } catch (e: any) {
                const error = `Could not reach LBank: ${String(e?.name === "TimeoutError" ? "request timed out" : e?.message ?? "network error").slice(0, 200)}`;
                await logEvent("check", { ok: false, error });
                return json({ ok: false, error });
              }
            }
            if (action === "order-check") {
              if (!hasKeys) return json({ ok: false, error: "No LBank API key and secret are saved yet." });
              if (limited(`${projectId}:${user.id}:order-check`, 4)) return json({ ok: false, error: "Too many checks. Wait a minute and try again." }, 429);
              let r;
              try { r = await bt.checkOrderTools(lb, cfg); } catch (e: any) { return json({ ok: false, error: String(e?.message ?? "Could not run the check.").slice(0, 200) }); }
              await logEvent("check", { ok: r.ok, what: "orders", ...(r.ok ? {} : { error: [r.list, r.cancel].filter((v) => !v.ok).map((v) => v.detail).join(" ").slice(0, 300) }) });
              return json(r);
            }
            if (action === "balance") return hasKeys ? json(await balances(cfg)) : json({ error: "missing_api_keys" }, 400);
            if (action !== "start" && action !== "stop") return json({ error: "unknown_action" }, 400);
            if (action === "start" && (await runnerLocked())) return json({ error: DELEGATED_MESSAGE }, 409);
            await setCfg({ is_running: action === "start" ? "true" : "false" });
            await logRunChange(action === "start" ? "true" : "false");
            return json({ running: action === "start", message: `Bot ${action === "start" ? "started" : "stopped"}.` });
          }

          // bot-tick: one market-making step for this account only.
          if (await runnerLocked()) {
            await confirmRunnerStopped(db, projectId, scope.account_id); // the caller's own runner only
            return json({ results: [{ skipped: "original_service_connected" }] });
          }
          const { runTick } = await import("@/lib/bot-tick.server");
          const tick = await runTick(db, lb, scope, cfg, (input as any).dryRun === true);
          await setCfg({ last_cloud_tick: new Date().toISOString() });
          return json(tick);
        } catch (e) {
          console.error("[project-fn]", name, e instanceof Error ? e.name : "error");
          return json({ error: "internal_error" }, 500);
        }
      },
    },
  },
});
