import { publishedAppUrl } from "./site";
export type ShareProject = { id: string; name: string; description: string | null; banner_url: string | null; icon_url: string | null; published_slug: string | null; custom_domain: string | null; custom_domain_verified: boolean | null };
const escape = (value: string) => value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

/** Metadata only: never add the description or banner to the visible app. */
export function applyProjectShare(html: string, project: ShareProject): string {
  const description = project.description?.trim();
  const image = project.banner_url || project.icon_url;
  if (!description && !image) return html;
  const url = project.custom_domain && project.custom_domain_verified
    ? `https://${project.custom_domain}/` : publishedAppUrl(project.published_slug ?? "");
  const imageUrl = image ? `https://pelluxai.com/api/public/project-share-image/${project.id}` : null;
  const tags: [string, string, string][] = [
    ['property', 'og:title', project.name], ['property', 'og:type', 'website'],
    ['property', 'og:url', url], ['name', 'twitter:card', image ? 'summary_large_image' : 'summary'],
    ['name', 'twitter:title', project.name],
  ];
  if (description) tags.push(['name', 'description', description], ['property', 'og:description', description], ['name', 'twitter:description', description]);
  if (imageUrl) tags.push(['property', 'og:image', imageUrl], ['name', 'twitter:image', imageUrl]);
  const keys = new Set(tags.map(([, key]) => key));
  const cleaned = html.replace(/<meta\b[^>]*>/gi, (tag) => {
    const key = tag.match(/\b(?:name|property)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
    return key && keys.has(key) ? '' : tag;
  });
  const metadata = tags.map(([attribute, key, value]) => `<meta ${attribute}="${key}" content="${escape(value)}">`).join('\n');
  return /<\/head>/i.test(cleaned) ? cleaned.replace(/<\/head>/i, `${metadata}\n</head>`) : metadata + cleaned;
}

const TRUSTED_IMAGE_HOSTS = /^(?:[a-z0-9-]+\.)*pelluxai\.(?:com|lovable\.app)$|^cadlirbnclqdlpezsraf\.supabase\.co$/;
export function isTrustedImageUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port && TRUSTED_IMAGE_HOSTS.test(u.hostname);
  } catch { return false; }
}

export function shareImageResponse(image: string | null): Response {
  if (!image) return new Response('No share image', { status: 404 });
  const match = image.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (match?.[1] && match[2] && match[2].length <= 600_000) {
    const bytes = Uint8Array.from(atob(match[2]), (c) => c.charCodeAt(0));
    return new Response(bytes, { headers: { 'content-type': `image/${match[1]}`, 'cache-control': 'public, max-age=60', 'x-content-type-options': 'nosniff' } });
  }
  // Only redirect to Pellux-owned hosts and this app's file storage, never caller-chosen sites.
  if (isTrustedImageUrl(image)) return Response.redirect(image, 302);
  return new Response('Invalid share image', { status: 404 });
}
