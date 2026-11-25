import { expect, test } from "bun:test";
import { isModuleLoadError, recoverModuleLoad } from "./module-load-recovery";

function browser(blocked = false) {
  const values = new Map();
  const result = {
    reloads: 0,
    location: {
      href: "https://pelluxai.com/chat?c=conversation#reply",
      reload() { result.reloads++; },
      replace(url) { this.href = url; result.reloads++; },
    },
    get sessionStorage() {
      if (blocked) throw new Error("Storage denied");
      return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
    },
  };
  return result;
}

test("recognizes Safari module import errors, not unrelated application errors", () => {
  expect(isModuleLoadError(new TypeError("Importing a module script failed."))).toBe(true);
  expect(isModuleLoadError(new TypeError("Failed to fetch dynamically imported module: /assets/chat.js"))).toBe(true);
  expect(isModuleLoadError(new Error("Invalid password"))).toBe(false);
  expect(isModuleLoadError(new TypeError("Failed to fetch"))).toBe(false);
});

test("recovery reloads only once within a minute", () => {
  const target = browser();
  expect(recoverModuleLoad(target, 100_000)).toBe(true);
  expect(recoverModuleLoad(target, 100_001)).toBe(false);
  expect(target.reloads).toBe(1);
});

test("route failures delegate to the early banner without a competing reload", () => {
  const target = browser();
  let calls = 0;
  target.__pelluxRecoverModule = () => { calls++; return false; };
  expect(recoverModuleLoad(target)).toBe(false);
  expect(calls).toBe(1);
  expect(target.reloads).toBe(0);
});

test("blocked storage recovery preserves Chat and prevents reload loops", () => {
  const target = browser(true);
  expect(recoverModuleLoad(target, 100_000)).toBe(true);
  const url = new URL(target.location.href);
  expect(url.pathname).toBe("/chat");
  expect(url.searchParams.get("c")).toBe("conversation");
  expect(url.hash).toBe("#reply");
  expect(recoverModuleLoad(target, 100_001)).toBe(false);
  expect(target.reloads).toBe(1);
});