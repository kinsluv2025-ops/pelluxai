import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "crypto";

// Resend inbound mail (email.received) for LuxMail. Svix-signed; body fetched from Resend by id.
const LUXMAIL_ID = "33ff486c-f5db-46f1-af5f-ffee106d9497";
const MAX_INBOX = 200;

function verifySvix(secret: string, id: string, ts: string, body: string, sigHeader: string): boolean {
  if (!id || !ts || !sigHeader) return false;
  const t = Number(ts);
  if (!Number.isFinite(t) || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest();
  return sigHeader.split(" ").some((part) => {
    const [ver, sig] = part.split(",");
    if (ver !== "v1" || !sig) return false;
    const got = Buffer.from(sig, "base64");
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}

export const Route = createFileRoute("/api/public/resend-inbound")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = (process.env["WEBHOOK_SIGNING_SECRET"] || process.env["RESEND_WEBHOOK_SECRET"])?.trim();
        if (!secret) return new Response("Not configured", { status: 503 });
        const body = await request.text();
        if (body.length > 200_000) return new Response("Too large", { status: 413 });
        const ok = verifySvix(secret, request.headers.get("svix-id") ?? "", request.headers.get("svix-timestamp") ?? "", body, request.headers.get("svix-signature") ?? "");
        if (!ok) return new Response("Invalid signature", { status: 401 });
        let evt: any;
        try { evt = JSON.parse(body); } catch { return new Response("Bad JSON", { status: 400 }); }
        if(evt?.type!=="email.received"){
          const {deliveryStatuses,updateDelivery}=await import("@/lib/luxmail-delivery.server");
          const status=deliveryStatuses[String(evt?.type??"")];if(!status)return new Response("ignored");
          const id=String(evt?.data?.email_id??"");const at=String(evt?.created_at??"");
          if(!/^[A-Za-z0-9-]{8,80}$/.test(id)||!Number.isFinite(Date.parse(at)))return new Response("Bad event",{status:400});
          const {supabaseAdmin:db}=await import("@/integrations/supabase/client.server");
          try { await updateDelivery(db,LUXMAIL_ID,id,status,at);return new Response("ok"); }catch{return new Response("Email logs need retry",{status:503});}
        }
        const emailId = String(evt?.data?.email_id ?? "");
        if (!/^[A-Za-z0-9-]{8,80}$/.test(emailId)) return new Response("Bad id", { status: 400 });
        const key = process.env["RESEND_API_KEY"];
        if (!key) return new Response("Not configured", { status: 503 });
        const r = await fetch(`https://api.resend.com/emails/receiving/${emailId}`, { headers: { Authorization: `Bearer ${key}` } }).catch(() => null);
        if (!r || !r.ok) return new Response("Fetch failed", { status: 502 }); // Resend retries
        const e: any = await r.json();
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const boxKey = { project_id: LUXMAIL_ID, account_id: LUXMAIL_ID, config_key: "mail_inbox" };
        const { data: row } = await (db as any).from("project_fn_config").select("config_value").match(boxKey).maybeSingle();
        let box: any[] = [];
        try { box = row?.config_value ? JSON.parse(row.config_value) : []; } catch {}
        if (!Array.isArray(box)) box = [];
        if (box.some((m) => m?.id === emailId)) return new Response("ok");
        const to = Array.isArray(e?.to) ? e.to.map(String).join(", ") : String(evt.data?.to ?? "");
        const msg = {
          id: emailId,
          from: String(e?.from ?? evt.data?.from ?? "").slice(0, 320),
          to: to.slice(0, 1000),
          subject: String(e?.subject ?? evt.data?.subject ?? "(No subject)").slice(0, 200),
          text: String(e?.text ?? "").slice(0, 5000),
          receivedAt: String(e?.created_at ?? evt.created_at ?? new Date().toISOString()),
          status: "received",
        };
        try { await (await import("@/lib/mailboxes.server")).fileInbound(db, LUXMAIL_ID, msg); }
        catch { return new Response("Mailbox storage unavailable", { status: 503 }); }
        box = [msg, ...box].slice(0, MAX_INBOX);
        await (db as any).from("project_fn_config").upsert({ ...boxKey, config_value: JSON.stringify(box), updated_at: new Date().toISOString() }, { onConflict: "project_id,account_id,config_key" });
        return new Response("ok");
      },
    },
  },
});
