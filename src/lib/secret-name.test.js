import { expect, test } from "vitest";
import { maskSecret, normalizeSecretName, SECRET_NAME_RE } from "./secret-name";
test("names normalize to env-var style", () => {
  expect(normalizeSecretName("stripe secret-key")).toBe("STRIPE_SECRET_KEY");
  expect(SECRET_NAME_RE.test("1BAD")).toBe(false);
});
test("mask never reveals more than 4 characters", () => {
  expect(maskSecret("sk_live_abcdefghijk")).toBe("sk_l••••••••");
  expect(maskSecret("short")).toBe("••••••••");
});
