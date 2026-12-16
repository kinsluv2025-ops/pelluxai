import { githubCallbackOrigin } from './github-origin';

/** Project Google and Apple sign-in share the exact platform-owned origin allowlist. */
export function projectGoogleOrigin(origin: string, allowDevelopment = false): string {
  return githubCallbackOrigin(origin, allowDevelopment);
}