import { checkAdsenseReadiness, normalizeLiveSite, summarizeReadiness, type SitePage } from "./vibesave-adsense-readiness";
import { legacyAdNetworks, parseAdNetworksSource } from "./vibesave-ads";
import { VIBESAVE_PAGES } from "./vibesave-pages";
import { readCustomTags } from "./project-custom-tags";

const PATHS = ["index.html", "ads.txt", "src/App.tsx", "src/components/HomeGuide.tsx", "src/components/SiteFooter.tsx", "src/lib/adNetworks.ts", "src/lib/sitePages.ts"];
type Pages = { privacy: SitePage; about: SitePage; contact: SitePage };

function readPages(content: string | undefined): Pages | null {
  if (content === undefined) return structuredClone(VIBESAVE_PAGES);
  try {
    const saved = JSON.parse(content.replace(/^[\s\S]*?export default /, "").replace(/;\s*$/, "")) as Record<string, unknown>;
    const page = (key: string): SitePage => {
      const value = saved[key] as Record<string, unknown> | undefined;
      if (!value || typeof value["title"] !== "string" || typeof value["body"] !== "string") throw new Error("unreadable");
      return { title: value["title"], body: value["body"] };
    };
    return { privacy: page("privacy"), about: page("about"), contact: page("contact") };
  } catch { return null; }
}

/** Read-only: reports what the saved VibeSave site and its live address show; never edits pages, ads or files. */
export async function vibeSaveAdsenseReadiness(db: any, projectId: string, isAdmin: boolean, input: Record<string, unknown>) {
  if (!isAdmin || projectId !== "4cbbd551-5c10-459f-816c-90bfaa1ef40a") return { error: "Only the VibeSave owner can see this checklist.", status: 403 };
  const { data, error } = await db.from("project_files").select("path,content").eq("project_id", projectId).in("path", PATHS);
  if (error) return { error: "Could not load the checklist. Try again.", status: 503 };
  const files = new Map<string, string>(((data ?? []) as { path: string; content: string }[]).map((row) => [row.path, String(row.content ?? "")]));
  const pages = readPages(files.get("src/lib/sitePages.ts"));
  if (!pages) return { error: "Saved pages could not be read, so the checklist could not run.", status: 503 };
  const home = files.get("index.html") ?? "";
  const verification = readCustomTags(home, "verification");
  const savedNetworks = files.get("src/lib/adNetworks.ts");
  const networks = savedNetworks !== undefined ? parseAdNetworksSource(savedNetworks) : legacyAdNetworks(verification, readCustomTags(home, "ads"));
  const items = checkAdsenseReadiness({
    pages,
    footerSource: files.get("src/components/SiteFooter.tsx") ?? "",
    // The home page is App plus the written guide it shows.
    appSource: `${files.get("src/App.tsx") ?? ""}\n${files.get("src/components/HomeGuide.tsx") ?? ""}`,
    networks,
    verification,
    adsTxt: files.get("ads.txt") ?? "",
    live: normalizeLiveSite(input["live"]),
  });
  return { items, summary: summarizeReadiness(items), checkedAt: new Date().toISOString() };
}
