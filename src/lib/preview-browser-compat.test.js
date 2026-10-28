import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { PREVIEW_BROWSER_COMPAT, createPreviewBrowserCompat } from "./preview-browser-compat";
import { readPreviewStorage, updatePreviewStorage } from "./preview-storage";

const script = PREVIEW_BROWSER_COMPAT.slice(8, -9);

describe("isolated preview compatibility", () => {
  it("retains blocked storage writes after a new preview instance loads", () => {
    const makeWindow = () => {
      const window = { origin: "null", parent: { postMessage(data) { updatePreviewStorage("reload-test", data); } } };
      for (const name of ["localStorage", "sessionStorage"]) Object.defineProperty(window, name, { configurable: true, get() { throw new Error("blocked"); } });
      return window;
    };
    const first = makeWindow();
    runInNewContext(script, { window: first, navigator: {} });
    first.localStorage.setItem("symbol", "ghd_usdt");
    first.sessionStorage.setItem("page", "/admin");
    const next = makeWindow();
    runInNewContext(createPreviewBrowserCompat(readPreviewStorage("reload-test")).slice(8, -9), { window: next, navigator: {} });
    expect(next.localStorage.getItem("symbol")).toBe("ghd_usdt");
    expect(next.sessionStorage.getItem("page")).toBe("/admin");
    expect(readPreviewStorage("other-project").localStorage).toEqual({});
    next.localStorage.removeItem("symbol");
    expect(readPreviewStorage("reload-test").localStorage.symbol).toBeUndefined();
    next.sessionStorage.clear();
    expect(readPreviewStorage("reload-test").sessionStorage).toEqual({});
  });
  it("lets the app read and write when both storage getters are blocked", () => {
    const window = { origin: "null" };
    for (const name of ["localStorage", "sessionStorage"]) {
      Object.defineProperty(window, name, { configurable: true, get() { throw new Error("SecurityError"); } });
    }
    const navigator = { locks: { request() { throw new Error("Access denied"); } } };
    runInNewContext(script, { window, navigator });
    for (const storage of [window.localStorage, window.sessionStorage]) {
      expect(storage.getItem("account")).toBeNull();
      storage.setItem("account", 42);
      expect(storage.getItem("account")).toBe("42");
      expect(storage.length).toBe(1);
      expect(storage.key(0)).toBe("account");
      storage.removeItem("account");
      expect(storage.getItem("account")).toBeNull();
      storage.setItem("other", "value");
      storage.clear();
      expect(storage.length).toBe(0);
    }
    expect(navigator.locks).toBeUndefined();
  });

  it("keeps available storage and locks unchanged outside opaque sandboxes", () => {
    const localStorage = { setItem() {}, removeItem() {}, getItem() { return "saved"; } };
    const sessionStorage = { ...localStorage };
    const locks = { request() {} };
    const window = { origin: "https://project.example", localStorage, sessionStorage };
    const navigator = { locks };
    runInNewContext(script, { window, navigator });
    expect(window.localStorage).toBe(localStorage);
    expect(window.sessionStorage).toBe(sessionStorage);
    expect(navigator.locks).toBe(locks);
  });

  it("falls back when storage exists but writes are blocked", () => {
    const blocked = { setItem() { throw new Error("QuotaExceededError"); } };
    const window = { origin: "null", localStorage: blocked, sessionStorage: blocked };
    runInNewContext(script, { window, navigator: {} });
    window.localStorage.setItem("theme", "dark");
    expect(window.localStorage.getItem("theme")).toBe("dark");
    expect(window.sessionStorage.getItem("theme")).toBeNull();
  });
});