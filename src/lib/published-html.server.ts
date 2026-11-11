import { inlineLocalAssets } from "@/lib/inline-assets";

/** Turns a published project's index.html into a self-contained page, matching the editor preview. */
export async function renderPublishedHtml(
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
