/** Installation URLs stay within the project, never the Pellux workspace. */
export function projectInstallManifest(content: string, name: string, base: string, assetOrigin: string | null) {
  let manifest: Record<string, any> = {};
  try { if (content.length <= 100_000) manifest = JSON.parse(content); } catch { /* Invalid owner metadata uses safe defaults. */ }
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) manifest = {};
  const icons = (Array.isArray(manifest['icons']) ? manifest['icons'] : []).slice(0, 8)
    .flatMap((icon: any) => {
      const src = typeof icon?.src === "string" ? icon.src : "";
      if (/^https:\/\//.test(src)) return [{ ...icon, src }];
      if (!assetOrigin || !src || src.startsWith("//") || /^[a-z]+:/i.test(src)) return [];
      return [{ ...icon, src: assetOrigin + (src.startsWith("/") ? src : "/" + src) }];
    });
  return { ...manifest, name: manifest['name'] || name, short_name: manifest['short_name'] || manifest['name'] || name,
    id: base, start_url: base, scope: base, display: manifest['display'] || "standalone", icons };
}