const RELOAD_KEY = "pellux-chunk-reload";
const URL_RELOAD_KEY = "_pellux_reload";
const RELOAD_COOLDOWN_MS = 60_000;

// Shared by runtime handlers and the pre-hydration script; stale HMR factories
// require a fresh page just like an outdated route chunk.
export const MODULE_LOAD_ERROR_PATTERN = /Importing a module script failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Unable to preload CSS|Loading (?:chunk|CSS chunk) .+ failed|No factory registered for module|MissingFactoryError|Importing binding name .+ is not found|does not provide an export named/i;

export function isModuleLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return MODULE_LOAD_ERROR_PATTERN.test(message);
}

type RecoveryBrowser = Pick<Window, "location" | "sessionStorage"> & {
  __pelluxRecoverModule?: () => boolean;
};

/** Reload fresh assets once, including in browsers that deny session storage. */
export function recoverModuleLoad(browser: RecoveryBrowser, now = Date.now()): boolean {
  // The pre-hydration guard owns the banner, delay and cooldown when present.
  if (browser.__pelluxRecoverModule) return browser.__pelluxRecoverModule();
  const url = new URL(browser.location.href);
  let last = Number(url.searchParams.get(URL_RELOAD_KEY) || 0);
  let storageAvailable = true;
  try {
    const stored = browser.sessionStorage.getItem(RELOAD_KEY);
    // The previous recovery guard used "1" instead of a timestamp.
    if (stored !== "1") last = Math.max(last, Number(stored) || 0);
    if (last && now - last < RELOAD_COOLDOWN_MS) return false;
    browser.sessionStorage.setItem(RELOAD_KEY, String(now));
  } catch {
    storageAvailable = false;
  }
  if (last && now - last < RELOAD_COOLDOWN_MS) return false;
  if (storageAvailable) {
    browser.location.reload();
  } else {
    // A URL timestamp survives reload even when both browser stores are blocked.
    url.searchParams.set(URL_RELOAD_KEY, String(now));
    browser.location.replace(url.href);
  }
  return true;
}

let installed = false;
export function installModuleLoadRecovery() {
  if (typeof window === "undefined" || installed) return;
  installed = true;
  if ((window as RecoveryBrowser).__pelluxRecoverModule) return;
  window.addEventListener("vite:preloadError", (event) => {
    if (recoverModuleLoad(window)) event.preventDefault();
  });
  window.addEventListener("unhandledrejection", (event) => {
    if (isModuleLoadError(event.reason) && recoverModuleLoad(window)) event.preventDefault();
  });
  window.addEventListener("error", (event) => {
    if (isModuleLoadError(event.error ?? event.message) && recoverModuleLoad(window)) event.preventDefault();
  });
}