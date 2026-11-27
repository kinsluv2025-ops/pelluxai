import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { findLeakedSecrets, overallStatus, tablesMissingRules, type SetupStep } from "./backend-setup";

const idInput = z.object({ projectId: z.string().uuid(), only: z.enum(["database", "rules", "secrets", "cloud"]).optional() });

/** Sets up the app's backend step by step and checks each step; never returns secret values. */
export const runBackendSetup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: { projectId: string; only?: "database" | "rules" | "secrets" | "cloud" }) => idInput.parse(i))
  .handler(async ({ data, context }) => {
    const { data: owned } = await context.supabase.from("projects").select("id").eq("id", data.projectId).eq("user_id", context.userId).maybeSingle();
    if (!owned) throw new Error("Only the project owner can do this.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const pid = data.projectId;
    const steps: SetupStep[] = [];
    const want = (id: string) => !data.only || data.only === id || (data.only === "database" && id === "rules");

    // 1. Database
    let dbReady = false;
    if (!want("database")) {
      const { data: row } = await db.from("app_databases").select("project_id").eq("project_id", pid).maybeSingle();
      dbReady = !!row;
    } else try {
      const { data: row } = await db.from("app_databases").select("project_id").eq("project_id", pid).maybeSingle();
      if (row) { dbReady = true; steps.push({ id: "database", label: "Database", status: "ok", detail: "Private database is running." }); }
      else {
        const { error } = await db.rpc("appdb_provision", { _project_id: pid, _user: context.userId });
        const { data: again } = await db.from("app_databases").select("project_id").eq("project_id", pid).maybeSingle();
        dbReady = !error && !!again;
        steps.push(dbReady ? { id: "database", label: "Database", status: "fixed", detail: "Private database created." } : { id: "database", label: "Database", status: "failed", detail: "Could not create the database. Try again shortly." });
      }
    } catch { steps.push({ id: "database", label: "Database", status: "failed", detail: "Database check failed." }); }

    // 2. Access rules (owner-only defaults, fail closed)
    if (!want("rules")) { /* not requested */ } else if (dbReady) {
      try {
        const { data: schema } = await db.rpc("appdb_schema", { _project_id: pid });
        const { data: rules } = await db.from("app_db_rules").select("table_name").eq("project_id", pid);
        const missing = tablesMissingRules((schema ?? []) as { table: string }[], rules ?? []);
        if (missing.length) {
          const { error } = await db.from("app_db_rules").upsert(missing.map((t) => ({ project_id: pid, table_name: t, read_rule: "owner", write_rule: "owner", writable_columns: [], updated_at: new Date().toISOString() })));
          steps.push(error ? { id: "rules", label: "Access rules", status: "failed", detail: "Could not save access rules." } : { id: "rules", label: "Access rules", status: "fixed", detail: `${missing.length} table(s) set to owner-only until you choose otherwise.` });
        } else steps.push({ id: "rules", label: "Access rules", status: "ok", detail: "Every table has an access rule." });
      } catch { steps.push({ id: "rules", label: "Access rules", status: "failed", detail: "Access rule check failed." }); }
    } else steps.push({ id: "rules", label: "Access rules", status: "skipped", detail: "Waits for the database." });

    // 4. Secrets stay private
    if (want("secrets")) try {
      const { data: files } = await db.from("project_files").select("path, content").eq("project_id", pid).limit(2000);
      const leaked = findLeakedSecrets(files ?? []);
      steps.push(leaked.length
        ? { id: "secrets", label: "Secrets protected", status: "warning", detail: `A private key appears in ${leaked.slice(0, 3).join(", ")}. Move it to Secrets and remove it from the file.` }
        : { id: "secrets", label: "Secrets protected", status: "ok", detail: "No private keys found in app files; saved secrets are hidden." });
    } catch { steps.push({ id: "secrets", label: "Secrets protected", status: "failed", detail: "Could not scan app files." }); }

    // 5. Cloud sign-in connection (optional)
    if (want("cloud")) try {
      const { data: sec } = await db.from("project_secrets").select("name").eq("project_id", pid).in("name", ["CLOUD_BACKEND_REF", "CLOUD_BACKEND_URL", "CLOUD_BACKEND_ANON_KEY"]);
      const names = new Set((sec ?? []).map((r: any) => r.name));
      if (!names.has("CLOUD_BACKEND_REF")) steps.push({ id: "cloud", label: "Cloud sign-in", status: "skipped", detail: "Optional. Turn on in Cloud backend when the app needs its own accounts." });
      else if (names.has("CLOUD_BACKEND_URL") && names.has("CLOUD_BACKEND_ANON_KEY")) steps.push({ id: "cloud", label: "Cloud sign-in", status: "ok", detail: "Connected." });
      else steps.push({ id: "cloud", label: "Cloud sign-in", status: "warning", detail: "Still starting. Open Cloud backend to finish connecting." });
    } catch { steps.push({ id: "cloud", label: "Cloud sign-in", status: "failed", detail: "Could not check the cloud connection." }); }

    return { overall: overallStatus(steps), steps };
  });
