import { inlineLocalAssets } from "@/lib/inline-assets";
import { gateProjectConsentHtml } from "@/lib/project-consent-html";

/** Turns a published project's index.html into a self-contained page, matching the editor preview. */
export async function renderPublishedHtml(...args: Parameters<typeof renderRaw>): Promise<string> {
  let html = gateProjectConsentHtml(await renderRaw(...args));
  const { data: project } = await args[0].from("projects").select("id, name, description, banner_url, icon_url, published_slug, custom_domain, custom_domain_verified").eq("id", args[1]).eq("is_published", true).maybeSingle();
  if (project) {
    const { applyProjectShare } = await import("./project-share");
    html = applyProjectShare(html, project);
  }
  const { data } = await args[0].from("project_code_protection").select("obfuscate_publish").eq("project_id", args[1]).maybeSingle();
  if (!data?.obfuscate_publish) return html;
  const { protectPublishedHtml } = await import("@/lib/code-protection");
  return protectPublishedHtml(html);
}

async function renderRaw(
  supabaseAdmin: { from: (t: string) => any },
  projectId: string,
  indexHtml: string,
): Promise<string> {
  const { data } = await supabaseAdmin
    .from("project_files")
    .select("path, content")
    .eq("project_id", projectId)
    .neq("path", "package-lock.json")
    .limit(1000);
  const files = (data ?? []) as { path: string; content: string }[];
  // React/TS source projects have no build output: compile them the same way the editor preview does.
  if (/<script[^>]+src=["'][^"']+\.(?:tsx|ts|jsx)["']/i.test(indexHtml)) {
    const { compileProject } = await import("@/lib/browser-compiler");
    const result = compileProject(files);
    if ("html" in result) return result.html;
    return indexHtml;
  }
  return inlineLocalAssets(indexHtml, files);
}
