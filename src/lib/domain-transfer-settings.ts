import { z } from "zod";

export const receivingRegistrarSchema = z.enum(["namecheap", "godaddy", "dynadot", "porkbun"]);
export const transferSettingsSchema = z.object({ receivingRegistrar: receivingRegistrarSchema.nullable() });
export const TRANSFER_SETTINGS_KEY = "DOMAIN_TRANSFER_SETTINGS";

export function readTransferSettings(value: string | null | undefined) {
  try {
    const parsed = transferSettingsSchema.safeParse(JSON.parse(value ?? "null"));
    if (parsed.success) return parsed.data;
  } catch { /* Treat invalid stored settings as unconfigured. */ }
  return { receivingRegistrar: null };
}