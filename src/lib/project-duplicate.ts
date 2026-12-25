/** Longest project name the app accepts. */
export const PROJECT_NAME_MAX = 80;

const SUFFIX = " (Copy)";

/** Default name offered for a duplicate: "<name> (Copy)", shortened so it always fits. */
export function duplicateName(name: string): string {
  const base = name.trim() || "Untitled project";
  return `${base.slice(0, PROJECT_NAME_MAX - SUFFIX.length).trimEnd()}${SUFFIX}`;
}

/**
 * Connection file given to a copy whose original had its own cloud backend: it loads and
 * keeps the same exports, but points nowhere, so the copy can't reach the original's data.
 */
export const UNCONNECTED_CLIENT = `import { createClient } from "@supabase/supabase-js";

// This copy is not connected to a backend yet. Connect one in Integrations → Cloud & data.
export const SUPABASE_URL = "";
export const SUPABASE_ANON_KEY = "";
export const isBackendConfigured = false;
export const isSupabaseConfigured = false;
export const supabase = createClient("https://not-connected.invalid", "not-connected");
`;
