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

test("recognizes missing dev module factories without treating application factories as broken assets", () => {
  expect(isModuleLoadError(new Error("No factory registered for module src/lib/client-id.ts"))).toBe(true);
  expect(isModuleLoadError("MissingFactoryError: src/lib/client-id.ts")).toBe(true);
  expect(isModuleLoadError(new Error("Factory could not create a project"))).toBe(false);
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
import { MODULE_LOAD_ERROR_PATTERN as P2 } from './module-load-recovery';
test('stale export bindings trigger recovery', () => {
  expect(P2.test("Importing binding name 'Bn' is not found.")).toBe(true);
  expect(P2.test("The requested module './x.js' does not provide an export named 'Bn'")).toBe(true);
  expect(P2.test('Binding failed')).toBe(false);
});
