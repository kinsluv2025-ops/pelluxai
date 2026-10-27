import { expect, test } from "bun:test";
import { isStripeSecretKey, selectStripeSecretKey } from "./stripe-key";
test("Stripe key identifiers and public keys cannot authorize checkout", () => {
  expect(isStripeSecretKey("mk_example")).toBe(false);
  expect(isStripeSecretKey("pk_test_example")).toBe(false);
});
test("an invalid saved credential does not hide a valid environment credential", () => {
  expect(selectStripeSecretKey("mk_example", "sk_test_example")).toBe("sk_test_example");
});
test("valid saved secret and restricted keys retain precedence", () => {
  expect(selectStripeSecretKey("rk_live_example", "sk_test_example")).toBe("rk_live_example");
});