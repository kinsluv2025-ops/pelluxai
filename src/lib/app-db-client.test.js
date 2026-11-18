import { describe, it, expect } from "vitest";
import { allowed, buildQuery } from "./app-db-client.server";

const anon = { accountId: null, isAdmin: false };
const member = { accountId: "acc1", isAdmin: false };

describe("app database visitor rules", () => {
  it("public tables are readable without signing in", () => expect(allowed("public", anon)).toBe(true));
  it("members tables need a signed-in account", () => expect(allowed("members", anon)).toBe(false));
  it("admin-only tables are closed to members", () => expect(allowed("admin", member)).toBe(false));
  it("owner rule limits reads to the caller's rows", () => {
    const b = buildQuery({ op: "select", table: "notes" }, "owner", member);
    expect(b.sql).toContain('"owner_id"::text = $1');
    expect(b.params).toEqual(["acc1"]);
  });
  it("owner rule stamps inserts with the caller's id", () => {
    const b = buildQuery({ op: "insert", table: "notes", values: { title: "x", owner_id: "someone" } }, "owner", member);
    expect(b.params).toEqual(["x", "acc1"]);
  });
  it("rejects unsafe identifiers", () => {
    expect(buildQuery({ op: "select", table: 'x"; drop' }, "public", anon)).toEqual({ error: "invalid_table" });
  });
  it("update numbers SET params before WHERE params", () => {
    const b = buildQuery({ op: "update", table: "t", values: { a: 1 }, where: { id: 5 } }, "members", member);
    expect(b.sql).toBe('UPDATE "t" SET "a" = $1 WHERE "id"::text = $2 RETURNING *');
  });
});
