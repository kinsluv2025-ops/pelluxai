import { expect, test } from "bun:test";
import { formatPrice } from "./marketplace.functions";

test("no price shows nothing", () => expect(formatPrice(null, "USD")).toBeNull());
test("zero price is Free", () => expect(formatPrice(0, "USD")).toBe("Free"));
test("250 USD", () => expect(formatPrice(25000, "USD")).toBe("250 USD"));
test("cents kept", () => expect(formatPrice(1999, "EUR")).toBe("19.99 EUR"));
