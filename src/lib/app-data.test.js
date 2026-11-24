import { describe, expect, it } from "vitest";
import { canRead, canWrite, matches, parseOr } from "./app-data.server";

const row = (owner, data) => ({ id: "r1", owner, data });
const A = { accountId: "a", isAdmin: false };
const B = { accountId: "b", isAdmin: false };
const ADMIN = { accountId: "z", isAdmin: true };
const ANON = { accountId: null, isAdmin: false };

describe("app data access", () => {
  it("anyone can read public tables like posts", () => {
    expect(canRead("posts", row("a", {}), ANON)).toBe(true);
  });
  it("private rows are hidden from other accounts and signed-out visitors", () => {
    expect(canRead("messages", row("a", { receiver_id: "c" }), B)).toBe(false);
    expect(canRead("messages", row("a", {}), ANON)).toBe(false);
  });
  it("a person named in a private row can read it", () => {
    expect(canRead("messages", row("a", { receiver_id: "b" }), B)).toBe(true);
  });
  it("the admin can read and change everything", () => {
    expect(canRead("payouts", row("a", {}), ADMIN)).toBe(true);
    expect(canWrite("app_settings", row("a", {}), ADMIN)).toBe(true);
  });
  it("only the owner can change their row", () => {
    expect(canWrite("posts", row("a", {}), A)).toBe(true);
    expect(canWrite("posts", row("a", {}), B)).toBe(false);
  });
  it("normal accounts cannot grant roles or change app settings", () => {
    expect(canWrite("user_roles", null, A)).toBe(false);
    expect(canWrite("app_settings", null, A)).toBe(false);
  });
  it("signed-out visitors cannot write", () => {
    expect(canWrite("posts", null, ANON)).toBe(false);
  });
  it("filters and or-strings match like the old database", () => {
    const r = { user_id: "a", status: "open", n: 5 };
    expect(matches(r, { filters: [{ op: "eq", col: "user_id", val: "a" }, { op: "gte", col: "n", val: 3 }] })).toBe(true);
    expect(matches(r, { or: "status.eq.closed,user_id.eq.a" })).toBe(true);
    expect(matches(r, { or: "status.eq.closed,user_id.eq.b" })).toBe(false);
    expect(parseOr("id.in.(1,2)")[0]).toEqual({ col: "id", op: "in", val: ["1", "2"] });
  });
});

import { allowOnly, fieldsFromSource } from "./app-data.server";
describe("app record fields", () => {
  it("drops fields the app's own code never names", () => {
    const fields = fieldsFromSource(["insert({ title, body: text })"]);
    expect(allowOnly({ id: "1", title: "t", body: "b", tier: "vip" }, fields)).toEqual({ id: "1", title: "t", body: "b" });
  });
});
