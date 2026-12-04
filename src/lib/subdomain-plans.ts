// Pure helpers for selling subdomains of a project's own domain on yearly plans (owner-editable prices and limits).
import { z } from "zod";

export const subdomainPlanSchema = z.object({
  id: z.enum(["starter", "plus", "unlimited"]),
  name: z.string().trim().min(1).max(40),
  limit: z.number().int().min(1).max(1000).nullable(), // null = unlimited
  priceCents: z.number().int().min(50).max(1000000),
});
export const subdomainSettingsSchema = z.object({
  enabled: z.boolean(),
  baseDomain: z.string().trim().toLowerCase().regex(/^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/, "Enter a domain such as nameydm.com"),
  plans: z.array(subdomainPlanSchema).length(3),
});
export type SubdomainPlan = z.infer<typeof subdomainPlanSchema>;
export type SubdomainSettings = z.infer<typeof subdomainSettingsSchema>;

export const DEFAULT_SUBDOMAIN_SETTINGS: SubdomainSettings = {
  enabled: false,
  baseDomain: "nameydm.com",
  plans: [
    { id: "starter", name: "Starter", limit: 2, priceCents: 100 },
    { id: "plus", name: "Plus", limit: 5, priceCents: 500 },
    { id: "unlimited", name: "Unlimited", limit: null, priceCents: 1000 },
  ],
};
export const SUBDOMAIN_SETTINGS_KEY = "SUBDOMAIN_SETTINGS";
export const SUBDOMAIN_PLAN_PREFIX = "SUBDOMAIN_PLAN_";
export const SUBDOMAIN_NAME_PREFIX = "SUBDOMAIN_NAME_";
export const SUBDOMAIN_CHECKOUT_PREFIX = "SUBDOMAIN_CHECKOUT_";
/** Safety cap so an "unlimited" plan cannot flood storage. */
export const UNLIMITED_CAP = 500;

export function readSubdomainSettings(raw: unknown): SubdomainSettings {
  try { const p = subdomainSettingsSchema.safeParse(typeof raw === "string" ? JSON.parse(raw) : raw); return p.success ? p.data : DEFAULT_SUBDOMAIN_SETTINGS; } catch { return DEFAULT_SUBDOMAIN_SETTINGS; }
}

const RESERVED = new Set(["www", "mail", "email", "smtp", "imap", "pop", "mx", "send", "rsend", "admin", "api", "app", "ftp", "ns1", "ns2", "dns", "support", "help", "billing", "root", "status", "cdn", "static", "dev", "test"]);

/** Returns the clean label, or an error message a visitor can read. */
export function checkSubdomainLabel(input: string): { ok: true; label: string } | { ok: false; message: string } {
  const label = String(input || "").trim().toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$/.test(label) || label.includes("--")) return { ok: false, message: "Use 3–63 letters, numbers or single hyphens, starting and ending with a letter or number." };
  if (RESERVED.has(label)) return { ok: false, message: "That name is reserved. Pick another one." };
  return { ok: true, label };
}

/** How many more subdomains an account may add under its plan. */
export function remainingSlots(limit: number | null, used: number): number {
  return Math.max(0, (limit ?? UNLIMITED_CAP) - used);
}

/** A plan counts only while paid and not past its paid-through date. */
export function planIsActive(p: { status?: string; periodEnd?: string | null } | null | undefined, now = Date.now()): boolean {
  if (!p || (p.status !== "active" && p.status !== "trialing")) return false;
  return !!p.periodEnd && Date.parse(p.periodEnd) > now;
}
