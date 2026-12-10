import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActiveUser } from "@/lib/active-user.server";

/** Plan mode: AI drafts a step-by-step plan; no files are changed. */
export const planProjectChanges = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: { projectId: string; instruction: string; tier?: "fast" | "deep" }) =>
    z
      .object({
        projectId: z.string().uuid(),
        instruction: z.string().min(2),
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
              'You plan changes to a small web project. Offer 1 to 3 different build options. The first option must be the most complete one, covering the whole request end to end, with a short descriptive title. Reply ONLY with JSON: {"options":[{"title":string,"summary":string,"plan":string}]}. "plan" is a short numbered markdown plan (what changes, which files, key decisions), no code, under 150 words each.',
          },
          { role: "user", content: `Project files:\n${ctx}\n\nRequest: ${data.instruction}` },
        ],
        model,
      );
      type Opt = { title: string; summary: string; plan: string };
      let options: Opt[] = [];
      try {
        const m = plan.match(/\{[\s\S]*\}/);
        const parsed = m ? JSON.parse(m[0]) : null;
        if (Array.isArray(parsed?.options)) {
          options = parsed.options
            .filter((o: any) => o && typeof o.plan === "string")
            .slice(0, 3)
            .map((o: any) => ({
              title: String(o.title ?? "Option").slice(0, 120),
              summary: String(o.summary ?? "").slice(0, 400),
              plan: String(o.plan).slice(0, 4_000),
            }));
        }
      } catch {
        /* fall through */
      }
      if (!options.length) options = [{ title: "Plan", summary: "", plan: plan.slice(0, 8_000) }];
      return { ok: true as const, plan: options[0]!.plan, options, error: null };
    } catch (error) {
      return {
        ok: false as const,
        plan: "",
        options: [] as { title: string; summary: string; plan: string }[],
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
  .validator((input: { projectId: string; slug: string }) =>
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
    try { await (await import("@/lib/notify.server")).sendPendingNotificationEmails(context.userId); } catch { /* alert email is best-effort */ }
    return { slug: data.slug };
  });

export const unpublishProject = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: { projectId: string }) => z.object({ projectId: z.string().uuid() }).parse(input))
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
  .validator((input: { projectId: string }) => z.object({ projectId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: row } = await (context.supabase as any)
      .from("projects")
      .select("is_published, published_slug, published_at, custom_domain, custom_domain_verified")
      .eq("id", data.projectId)
      .maybeSingle();
    const { data: owned } = await context.supabase.from("projects").select("id").eq("id", data.projectId).eq("user_id", context.userId).maybeSingle();
    const domain = row?.custom_domain as string | null | undefined;
    const { pelluxDnsRecords } = await import("@/lib/project-domain-dns.server");
    const dnsRecords = owned && domain ? pelluxDnsRecords(domain, data.projectId) : [];
    let cloudflare: import("@/lib/cloudflare-saas.server").HostnameStatus | null = null;
    let cloudflareCompanion: import("@/lib/cloudflare-saas.server").HostnameStatus | null = null;
    if (owned && domain) {
      const saas = await import("@/lib/cloudflare-saas.server");
      try { cloudflare = await saas.customHostnameStatus(domain); } catch { cloudflare = null; }
      // The companion name (www vs. bare) needs its own certificate, so its state
      // is shown separately instead of being hidden behind the saved domain's.
      const { companionHost } = await import("@/lib/domain-canonical");
      const companion = companionHost(domain);
      if (companion) { try { cloudflareCompanion = await saas.customHostnameStatus(companion); } catch { cloudflareCompanion = null; } }
    }
    return {
      cloudflare,
      cloudflareCompanion,
      isPublished: Boolean(row?.is_published),
      slug: (row?.published_slug as string | null) ?? null,
      publishedAt: (row?.published_at as string | null) ?? null,
      customDomain: (row?.custom_domain as string | null) ?? null,
      domainVerified: Boolean(row?.custom_domain_verified),
      dnsRecords,
    };
  });

const domainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/, "Enter a domain like app.example.com")
  .refine((d) => !/(^|\.)(pelluxai\.com|lovable\.app|lovable\.dev)$/.test(d), "Use a domain you own.");

/** Save a custom domain for a project and check whether its DNS already points to Pellux. */
export const setProjectDomain = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: { projectId: string; domain: string | null }) =>
    z.object({ projectId: z.string().uuid(), domain: domainSchema.nullable() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: saved, error } = await (context.supabase as any)
      .from("projects")
      .update({ custom_domain: data.domain, custom_domain_verified: false })
      .eq("id", data.projectId)
      .eq("user_id", context.userId)
      .select("id");
    if (error) {
      if (String(error.code) === "23505") throw new Error("That domain is already used by another project.");
      throw new Error("Could not save the domain.");
    }
    if (!saved?.length) throw new Error("Only the project owner can change its domain.");
    // Saving a domain is not proof of ownership; Check DNS starts hosting.
    const hostingNote = data.domain ? "Check DNS to verify ownership before secure hosting starts." : null;
    return { ok: true, hostingNote };
  });

export const verifyProjectDomain = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: { projectId: string }) => z.object({ projectId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: row } = await (context.supabase as any)
      .from("projects")
      .select("custom_domain")
      .eq("id", data.projectId)
      .eq("user_id", context.userId)
      .maybeSingle();
    const domain = row?.custom_domain as string | undefined;
    if (!domain) throw new Error("Add a domain first.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { verifyStoredProjectDns } = await import("@/lib/project-domain-dns.server");
    const result = await verifyStoredProjectDns(supabaseAdmin, data.projectId, domain);
    if (!result.available) throw new Error(result.message);
    const verified = result.verified;
    const { error } = await (context.supabase as any)
      .from("projects")
      .update({ custom_domain_verified: verified })
      .eq("id", data.projectId)
      .eq("user_id", context.userId)
      .eq("custom_domain", domain);
    if (error) throw new Error("Could not save domain verification");
    let companionNote: string | null = null;
    if (verified) {
      try {
        const pair = await (await import("@/lib/cloudflare-saas.server")).ensureCustomHostnamePair(domain);
        if (pair.configured && pair.companion) {
          companionNote = pair.companion.message === null
            ? `${pair.companion.hostname}: certificate requested.`
            : `${pair.companion.hostname}: ${pair.companion.message}`;
        }
      } catch { /* status shown separately */ }
      try { await (await import("@/lib/notify.server")).sendPendingNotificationEmails(context.userId); } catch { /* best-effort */ }
    }
    return { verified, message: result.message, companionNote };
  });

/** Chat mode: AI answers questions about the project; no files are changed. */
export const askProjectQuestion = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: { projectId: string; question: string; tier?: "fast" | "deep"; images?: string[] }) =>
    z
      .object({
        projectId: z.string().uuid(),
        question: z.string().min(1),
        tier: z.enum(["fast", "deep"]).optional(),
        images: z.array(z.string().regex(/^data:image\/(png|jpe?g|webp|gif);base64,/).max(6_000_000)).max(4).optional(),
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
      const answer = await generateTextOnce(
        [
          {
            role: "system",
            content:
              "You are Pellux AI, helping the owner of a small web project. Answer questions, explain the code and explore ideas in plain, friendly language. Do not change files. Keep answers under 250 words.",
          },
          data.images?.length
            ? {
                role: "user",
                content: [
                  { type: "text", text: `Project files:\n${ctx}\n\nQuestion (screenshots attached): ${data.question}` },
                  ...data.images.map((url) => ({ type: "image_url", image_url: { url } })),
                ] as any,
              }
            : { role: "user", content: `Project files:\n${ctx}\n\nQuestion: ${data.question}` },
        ],
        model,
      );
      return { ok: true as const, answer: answer.slice(0, 10_000), error: null };
    } catch (e) {
      return { ok: false as const, answer: "", error: e instanceof Error ? e.message : "Could not answer." };
    }
  });

/** Free pre-build check: explains the approach and asks questions only when the request is genuinely unclear. */
export const reviewBuildRequest = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: { projectId: string; instruction: string }) =>
    z.object({ projectId: z.string().uuid(), instruction: z.string().min(2).max(20_000) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { generateTextOnce } = await import("@/lib/ai/providers.server");
    const { parseBuildReview } = await import("@/lib/build-review");
    const { data: files } = await context.supabase.from("project_files").select("path").eq("project_id", data.projectId);
    const list = (files ?? []).slice(0, 80).map((f) => f.path).join("\n");
    try {
      const raw = await generateTextOnce(
        [
          {
            role: "system",
            content:
              'You review a request before an AI builder edits a web project. Reply with JSON only: {"clear": boolean, "approach": string, "questions": [{"question": string, "options": [string]}]}. "approach": 1-3 friendly plain sentences saying what you will build. Building is always paid with Pellux credits, so never ask about payment or the builder AI key. Set clear=false when the request is vague OR has several genuinely different ways to build it; then give 1-3 short questions with 2-4 concrete options each about how the app should work, e.g. whether it needs a real third-party API key (OpenAI, Stripe, maps, weather...) or should start with demo data, how users sign in, where data is saved, which main features or layout. Small or specific requests, fixes and error reports are always clear=true with no questions.',
          },
          { role: "user", content: `Project files:\n${list || "(empty project)"}\n\nRequest: ${data.instruction.slice(0, 4_000)}` },
        ],
        "google/gemini-3.8-flash",
      );
      return parseBuildReview(raw);
    } catch {
      return { clear: true, approach: "", questions: [] };
    }
  });

/** Free follow-up ideas shown as tappable chips after each reply, based on what just happened. */
export const suggestNextSteps = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: { projectId: string; request: string; reply: string }) =>
    z.object({ projectId: z.string().uuid(), request: z.string().max(4_000), reply: z.string().max(4_000) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: owner } = await context.supabase.from("projects").select("name").eq("id", data.projectId).maybeSingle();
    if (!owner) return { suggestions: [] as string[] };
    const { generateTextOnce } = await import("@/lib/ai/providers.server");
    try {
      const raw = await generateTextOnce(
        [
          { role: "system", content: 'Suggest 3-4 short next changes (max 6 words each) the owner of this web project would likely want next, based on the last request and reply. Reply with a JSON array of strings only.' },
          { role: "user", content: `Project: ${owner.name}\nLast request: ${data.request}\nReply: ${data.reply}` },
        ],
        "google/gemini-3.8-flash",
      );
      const m = raw.match(/\[[\s\S]*\]/);
      const arr = m ? (JSON.parse(m[0]) as unknown[]) : [];
      return { suggestions: arr.filter((s): s is string => typeof s === "string" && s.trim().length > 1).map((s) => s.trim().slice(0, 60)).slice(0, 4) };
    } catch {
      return { suggestions: [] as string[] };
    }
  });
