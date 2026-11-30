import { z } from "zod";

export const cloudConnectionSchema = z.object({
  projectId: z.string().uuid(),
  url: z.string().trim().max(200).regex(/^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/, "Enter a valid cloud project HTTPS address."),
  key: z.string().trim().max(4096).refine((key) => {
    if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return true;
    try {
      const parts = key.split(".");
      const payload = parts[1];
      if (parts.length !== 3 || !payload) return false;
      const decoded = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
      return decoded.role === "anon";
    } catch { return false; }
  }, "Use a publishable public key, never a private or service key."),
}).refine((v) => {
  // Legacy keys name their own project: the address must be that same project, so the check can't be aimed elsewhere.
  if (v.key.startsWith("sb_publishable_")) return true;
  try { const p = JSON.parse(atob(v.key.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/"))); return typeof p.ref === "string" && v.url.startsWith(`https://${p.ref}.supabase.co`); } catch { return false; }
}, { message: "This public key belongs to a different cloud project.", path: ["key"] }).transform((value) => ({ ...value, url: value.url.replace(/\/$/, "") }));