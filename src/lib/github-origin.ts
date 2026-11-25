import { SITE_URL, LOVABLE_URL } from './site';

const GITHUB_ORIGINS = new Set([
  SITE_URL,
  'https://www.pelluxai.com',
  LOVABLE_URL,
  'https://id-preview--ab70373c-a874-4b08-b453-633e9087857c.lovable.app',
]);

/** Exact origins only: a shared hosting suffix does not establish app ownership. */
export function githubCallbackOrigin(input: string, allowDevelopment = false): string {
  const url = new URL(input);
  const local = allowDevelopment && (url.origin === 'http://localhost:8080' || url.origin === 'http://127.0.0.1:8080');
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash || (!GITHUB_ORIGINS.has(url.origin) && !local)) {
    throw new Error('GitHub sign-in must return to an approved Pellux AI address.');
  }
  return url.origin;
}