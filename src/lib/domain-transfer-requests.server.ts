import { TRANSFER_OFFER, type transferRequestSchema } from "./domain-transfer-request";
import type { z } from "zod";

type Db = { from: (table: string) => any };
export async function saveTransferRequest(db: Db, projectId: string, account: { id: string; email: string | null }, request: z.infer<typeof transferRequestSchema>) {
  const { data, error } = await db.from("domain_transfer_requests").insert({
    project_id: projectId, account_id: account.id, domain: request.domain,
    current_registrar: request.currentRegistrar, contact_email: account.email, ...TRANSFER_OFFER,
  }).select("id,domain,current_registrar,status,offer_percent,offer_scope,created_at").single();
  if (!error) return { request: data, alreadyExists: false };
  if (error.code !== "23505") throw new Error("Could not save your transfer request. Please retry.");
  const existing = await db.from("domain_transfer_requests").select("id,domain,current_registrar,status,offer_percent,offer_scope,created_at")
    .eq("project_id", projectId).eq("account_id", account.id).eq("domain", request.domain).maybeSingle();
  if (existing.error || !existing.data) throw new Error("Could not read your existing request.");
  return { request: existing.data, alreadyExists: true };
}

export async function listTransferRequests(db: Db, projectId: string, page: number, accountId?: string) {
  let query = db.from("domain_transfer_requests").select(accountId
    ? "id,domain,current_registrar,status,offer_percent,offer_scope,created_at"
    : "id,domain,current_registrar,contact_email,account_id,status,offer_percent,offer_scope,created_at", { count: "exact" }).eq("project_id", projectId);
  if (accountId) query = query.eq("account_id", accountId);
  const { data, count, error } = await query.order("created_at", { ascending: false }).range(page * 50, page * 50 + 49);
  if (error) throw new Error("Could not load transfer requests.");
  return { requests: data ?? [], total: count ?? 0, page };
}