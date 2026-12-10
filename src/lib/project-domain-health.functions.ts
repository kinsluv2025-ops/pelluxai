import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveUser } from "./active-user.server";

export const checkProjectDomainHealth = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: unknown) => z.object({ projectId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: project, error } = await context.supabase.from("projects")
      .select("id, custom_domain, published_slug, is_published")
      .eq("id", data.projectId).eq("user_id", context.userId).maybeSingle();
    if (error || !project) throw new Error("Only the project owner can check this domain.");
    if (!project.custom_domain) throw new Error("Save a custom domain first.");
    const { checkDomain } = await import("./domain-health.server");
    const { pelluxDnsRecords } = await import("./project-domain-dns.server");
    const hosts = pelluxDnsRecords(project.custom_domain, project.id).filter(record => record.type === "A").map(record => record.name);
    if (project.published_slug) hosts.push(`${project.published_slug}.pelluxai.app`);
    const results = [];
    for (const host of [...new Set(hosts)]) {
      results.push(await checkDomain(host, project.id));
    }
    return { projectId: project.id, domain: project.custom_domain, published: project.is_published, checkedAt: new Date().toISOString(), results };
  });