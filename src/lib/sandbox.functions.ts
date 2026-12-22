// Authenticated sandbox endpoints. The client never sends shell commands:
// it picks one of the approved runtime profiles, and the server resolves the
// command.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActiveUser } from "@/lib/active-user.server";
import { enforceRateLimit } from "@/lib/api-guard.server";

const PROFILE_IDS = ["static", "node", "vite"] as const;

export const RUNTIME_PROFILE_OPTIONS = [
  { id: "static", label: "Static site (HTML/CSS/JS)" },
  { id: "node", label: "Node.js (npm start)" },
  { id: "vite", label: "Vite dev server" },
] as const;

export const getSandboxStatus = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async () => {
    const { sandboxStatusSummary, primeSandboxCredentials } = await import(
      "@/lib/sandbox/providers.server"
    );
    await primeSandboxCredentials();
    return sandboxStatusSummary();
  });

/** Latest sandbox for a project, refreshed against the provider. */
export const getProjectSandbox = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .validator((input: { projectId: string }) =>
    z.object({ projectId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: row } = await context.supabase
      .from("sandboxes")
      .select("*")
      .eq("project_id", data.projectId)
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!row) return null;

    if (row.status === "running" && row.external_id) {
      try {
        const { sandboxProviderById, primeSandboxCredentials } = await import(
          "@/lib/sandbox/providers.server"
        );
        await primeSandboxCredentials();
        const live = await sandboxProviderById(row.provider).status(row.external_id);
        if (live.status !== row.status) {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          await supabaseAdmin
            .from("sandboxes")
            .update({
              status: live.status,
              preview_url: live.previewUrl,
              updated_at: new Date().toISOString(),
            })
            .eq("id", row.id);
          return { ...row, status: live.status, preview_url: live.previewUrl };
        }
      } catch {
        // Status checks must never break the workspace UI.
      }
    }
    return row;
  });

export const startProjectSandbox = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: { projectId: string; profile?: (typeof PROFILE_IDS)[number] }) =>
    z
      .object({
        projectId: z.string().uuid(),
        profile: z.enum(PROFILE_IDS).default("static"),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    enforceRateLimit("project", context.userId);

    // Owning a file row is not owning the project: the sandbox row below rewrites the project's preview address.
    const { data: owned } = await context.supabase
      .from("projects")
      .select("id")
      .eq("id", data.projectId)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!owned) return { ok: false as const, error: "Only the project owner can run this project." };

    const { data: files, error } = await context.supabase
      .from("project_files")
      .select("path, content")
      .eq("project_id", data.projectId)
      .eq("user_id", context.userId);
    if (error) throw new Error("Could not read the project files.");
    if (!files?.length) return { ok: false as const, error: "This project has no files to run." };

    const { activeSandboxProvider, createSandboxWithFailover, RUNTIME_PROFILES, SandboxError, primeSandboxCredentials } =
      await import("@/lib/sandbox/providers.server");
    await primeSandboxCredentials();
    const provider = activeSandboxProvider();
    const profile = RUNTIME_PROFILES[data.profile];

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: created, error: insertError } = await supabaseAdmin
      .from("sandboxes")
      .insert({
        user_id: context.userId,
        project_id: data.projectId,
        provider: provider.id,
        status: "starting",
      })
      .select("id")
      .single();
    if (insertError || !created) return { ok: false as const, error: "Could not start a sandbox." };

    try {
      const { provider: used, handle } = await createSandboxWithFailover({
        files: files.map((f) => ({ path: f.path, content: f.content })),
        startCommand: profile.command,
        port: profile.port,
      });
      await supabaseAdmin
        .from("sandboxes")
        .update({
          provider: used.id,
          external_id: handle.externalId,
          status: handle.status,
          preview_url: handle.previewUrl,
          logs: handle.logs.slice(0, 8000),
          expires_at: handle.expiresAt ?? null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", created.id);
      return { id: created.id, ...handle };
    } catch (err) {
      const message =
        err instanceof SandboxError ? err.message : "The sandbox service is unavailable.";
      await supabaseAdmin
        .from("sandboxes")
        .update({ status: "failed", error: message, updated_at: new Date().toISOString() })
        .eq("id", created.id);
      return { ok: false as const, error: message };
    }
  });

export const stopProjectSandbox = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: { sandboxId: string }) =>
    z.object({ sandboxId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: row } = await context.supabase
      .from("sandboxes")
      .select("id, external_id, user_id, provider")
      .eq("id", data.sandboxId)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!row) throw new Error("Sandbox not found.");

    if (row.external_id) {
      const { sandboxProviderById, primeSandboxCredentials } = await import(
        "@/lib/sandbox/providers.server"
      );
      await primeSandboxCredentials();
      await sandboxProviderById(row.provider).stop(row.external_id);
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin
      .from("sandboxes")
      .update({ status: "stopped", preview_url: null, updated_at: new Date().toISOString() })
      .eq("id", row.id);
    return { ok: true };
  });

/** Owner terminal: runs one command in the caller's own running sandbox container. */
export const runSandboxCommand = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: { sandboxId: string; command: string }) =>
    z.object({ sandboxId: z.string().uuid(), command: z.string().trim().min(1).max(4000) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    enforceRateLimit("project", context.userId);
    const { data: row } = await context.supabase
      .from("sandboxes")
      .select("id, external_id, provider, status")
      .eq("id", data.sandboxId)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!row?.external_id || row.status !== "running") return { ok: false as const, error: "Start the sandbox first." };
    const { sandboxProviderById, primeSandboxCredentials, SandboxError } = await import("@/lib/sandbox/providers.server");
    await primeSandboxCredentials();
    const provider = sandboxProviderById(row.provider);
    if (!provider.exec) return { ok: false as const, error: "This sandbox service has no terminal." };
    try {
      const r = await provider.exec(row.external_id, data.command);
      return { ok: true as const, output: r.output, exitCode: r.exitCode };
    } catch (err) {
      return { ok: false as const, error: err instanceof SandboxError ? err.message : "The sandbox could not run that command." };
    }
  });
