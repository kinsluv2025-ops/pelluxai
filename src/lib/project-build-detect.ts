/** Returns a framework label when a project needs a build step to preview, else null. */
export function detectBuildProject(files: { path: string; content: string }[]): string | null {
  const index = files.find((f) => f.path === "index.html")?.content ?? "";
  const pkg = files.find((f) => f.path === "package.json")?.content ?? "";
  const loadsSource = /<script[^>]+src=["'][^"']*\.(tsx|ts|jsx)["']/i.test(index) ||
    /<script[^>]+src=["']\/?src\/main\.(js|tsx|ts|jsx)["']/i.test(index);
  const hasTooling = /"(vite|react-scripts|next|@vitejs\/[\w-]+|webpack)"/.test(pkg);
  if (!loadsSource && !(hasTooling && !index)) return null;
  if (/"next"/.test(pkg)) return "Next.js";
  if (/"react"/.test(pkg) || /\.(tsx|jsx)["']/.test(index)) return "React";
  if (/"vue"/.test(pkg)) return "Vue";
  if (/"svelte"/.test(pkg)) return "Svelte";
  return "source-code";
}
