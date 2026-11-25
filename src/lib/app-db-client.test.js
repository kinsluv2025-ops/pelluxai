import { describe, it, expect } from "vitest";
import { allowed, buildQuery, runAppDbQuery } from "./app-db-client.server";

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
    const b = buildQuery({ op: "insert", table: "notes", values: { title: "x", owner_id: "someone" } }, "owner", member, ["title"]);
    expect(b.params).toEqual(["x", "acc1"]);
  });
  it("rejects unsafe identifiers", () => {
    expect(buildQuery({ op: "select", table: 'x"; drop' }, "public", anon)).toEqual({ error: "invalid_table" });
  });
  it("update numbers SET params before WHERE params", () => {
    const b = buildQuery({ op: "update", table: "t", values: { a: 1 }, where: { id: 5 } }, "members", member, ["a"]);
    expect(b.sql).toBe('UPDATE "t" SET "a" = $1 WHERE "id"::text = $2 RETURNING *');
  });
  it.each(["insert", "update"])("rejects unapproved fields on %s without executing any SQL", async (op) => {
    let executed = false;
    const db = { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { write_rule: "members", writable_columns: ["title"] } }) }) }) }) }), rpc: async () => { executed = true; return {}; } };
    expect(await runAppDbQuery(db, "project", member, { op, table: "notes", where: { id: "note1" }, values: { title: "x", paid: true } })).toEqual({ error: "field_not_writable", status: 400 });
    expect(executed).toBe(false);
  });
  it("denies visitor field writes when no columns were approved", () => {
    expect(buildQuery({ op: "insert", table: "notes", values: { title: "x" } }, "members", member)).toEqual({ error: "field_not_writable" });
    expect(buildQuery({ op: "insert", table: "notes", values: { owner_id: "victim" } }, "owner", member)).toEqual({ error: "field_not_writable" });
  });
  it.each(["role", "is_admin", "balance", "permissions", "id"])("protects %s even if listed as editable", (field) => {
    expect(buildQuery({ op: "insert", table: "notes", values: { [field]: "admin" } }, "members", member, [field])).toEqual({ error: "field_not_writable" });
  });
  it("stamps approved identity fields with the signed-in account", () => {
    const result = buildQuery({ op: "insert", table: "notes", values: { user_id: "victim", title: "x" } }, "members", member, ["user_id", "title"]);
    expect(result.params).toEqual(["acc1", "x"]);
  });
  it("blocks identity transfers on updates", () => {
    expect(buildQuery({ op: "update", table: "notes", where: { id: 1 }, values: { owner_id: "victim" } }, "owner", member, ["owner_id"])).toEqual({ error: "field_not_writable" });
  });
  it("preserves verified administrator writes", () => {
    const result = buildQuery({ op: "insert", table: "notes", values: { role: "admin" } }, "admin", { accountId: "owner", isAdmin: true });
    expect(result.params).toEqual(["admin"]);
  });
});
