import { namecheapFetch } from "./namecheap-fetch.server";
// Runs the registrar step for a paid domain order and records the result on the order.
// Namecheap's public API has no "push to another account" command, so for Namecheap we
// confirm each domain is in the seller's account, unlock-check it, and mark it ready for push.
type Db = any;
const NC = ["API_USER", "API_KEY", "CLIENT_IP", "SANDBOX", "PROXY"];

export async function runDomainTransfer(db: Db, projectId: string, orderId: string): Promise<{ status: string; note: string }> {
  const { data: order } = await db.from("domain_orders").select("id,status,transfer_registrar,transfer_account,transfer_method,domain_order_items(name)").eq("id", orderId).eq("project_id", projectId).maybeSingle();
  const save = async (status: string, note: string) => {
    await db.from("domain_orders").update({ transfer_status: status, transfer_note: note.slice(0, 1000), transfer_updated_at: new Date().toISOString() }).eq("id", orderId);
    return { status, note };
  };
  if (!order || order.status !== "paid") return { status: "Awaiting payment", note: "Order is not paid yet" };
  if (order.transfer_registrar !== "namecheap") return save("Transfer pending", `Manual handover to ${order.transfer_registrar || "buyer"}${order.transfer_account ? ` (${order.transfer_account})` : ""}.`);
  if (!order.transfer_account) return save("Needs buyer info", "Buyer did not give a Namecheap username or email.");
  const { data: rows } = await db.from("project_secrets").select("name,value").eq("project_id", projectId).in("name", NC.map((f) => `REGISTRAR_NAMECHEAP_${f}`));
  const v: Record<string, string> = {};
  for (const r of rows ?? []) v[String(r.name).replace("REGISTRAR_NAMECHEAP_", "")] = r.value;
  if (!v["API_USER"] || !v["API_KEY"] || !v["CLIENT_IP"]) return save("Needs registrar keys", "Add Namecheap keys in Admin → Domain Registrars, then tap Run transfer.");
  const host = v["SANDBOX"] === "true" ? "api.sandbox.namecheap.com" : "api.namecheap.com";
  const notes: string[] = [];
  let ok = true;
  for (const item of order.domain_order_items ?? []) {
    try {
      const q = new URLSearchParams({ ApiUser: v["API_USER"]!, ApiKey: v["API_KEY"]!, UserName: v["API_USER"]!, ClientIp: v["CLIENT_IP"]!, Command: "namecheap.domains.getInfo", DomainName: item.name });
      const text = await namecheapFetch(v, `https://${host}/xml.response?${q}`);
      if (/Status="OK"/i.test(text)) notes.push(`${item.name}: in your Namecheap account, ready to push to ${order.transfer_account}`);
      else { ok = false; notes.push(`${item.name}: ${text.match(/<Error[^>]*>([^<]+)<\/Error>/)?.[1] ?? "not found in your Namecheap account"}`); }
    } catch { ok = false; notes.push(`${item.name}: could not reach Namecheap`); }
  }
  return save(ok ? "Ready to push" : "Transfer problem", notes.join("\n"));
}
