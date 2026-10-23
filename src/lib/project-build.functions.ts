import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActiveUser } from "@/lib/active-user.server";

/** Plan mode: AI drafts a step-by-step plan; no files are changed. */
export const planProjectChanges = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { projectId: string; instruction: string; tier?: "fast" | "deep" }) =>
    z
      .object({
        projectId: z.string().uuid(),
        instruction: z.string().min(2).max(4_000),
        tier: z.enum(["fast", "deep"]).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { generateTextOnce } = await import("@/lib/ai/providers.server");
    const { data: files } = await context.supabase
      .from("project_files")
      .select("path, content")
      .eq("project_id", data.projectId);
    const ctx = (files ?? [])
      .slice(0, 25)
      .map((f) => `--- ${f.path}\n${f.content.slice(0, 3_000)}`)
      .join("\n\n");
    const model = data.tier === "deep" ? "google/gemini-3.1-pro-preview" : "google/gemini-3.8-flash";
    try {
      const plan = await generateTextOnce(
        [
          {
            role: "system",
            content:
              "You plan changes to a small web project. Reply with a short numbered plan in plain markdown: what will change, which files, and key decisions. No code. Under 200 words.",
          },
          { role: "user", content: `Project files:\n${ctx}\n\nRequest: ${data.instruction}` },
        ],
        model,
      );
      return { ok: true as const, plan: plan.slice(0, 8_000), error: null };
    } catch (error) {
      return {
        ok: false as const,
        plan: "",
        error: error instanceof Error ? error.message : "Could not draft a plan.",
      };
    }
  });

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{1,47}$/, "Use 2-48 lowercase letters, numbers or dashes.");

export const publishProject = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { projectId: string; slug: string }) =>
    z.object({ projectId: z.string().uuid(), slug: slugSchema }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { error } = await (context.supabase as any)
      .from("projects")
      .update({ is_published: true, published_slug: data.slug, published_at: new Date().toISOString() })
      .eq("id", data.projectId)
      .eq("user_id", context.userId);
    if (error) {
      if (String(error.code) === "23505") throw new Error("That link name is taken. Try another.");
      throw new Error("Could not publish the project.");
    }
    return { slug: data.slug };
  });

export const unpublishProject = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { projectId: string }) => z.object({ projectId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await (context.supabase as any)
      .from("projects")
      .update({ is_published: false })
      .eq("id", data.projectId)
      .eq("user_id", context.userId);
    if (error) throw new Error("Could not unpublish.");
    return { ok: true };
  });

export const getPublishState = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .inputValidator((input: { projectId: string }) => z.object({ projectId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: row } = await (context.supabase as any)
      .from("projects")
      .select("is_published, published_slug, published_at")
      .eq("id", data.projectId)
      .maybeSingle();
    return {
      isPublished: Boolean(row?.is_published),
      slug: (row?.published_slug as string | null) ?? null,
      publishedAt: (row?.published_at as string | null) ?? null,
    };
  });
