import { describe, expect, it } from "vitest";
import { loadBuildChanges } from "./build-changes.server";

function client(tables) {
  return { from(table) {
    let rows = tables[table] ?? [];
    const q = {
      select() { return q; },
      eq(key, value) { rows = rows.filter((r) => r[key] === value); return q; },
      gt(key, value) { rows = rows.filter((r) => r[key] > value); return q; },
      order(key, { ascending }) { rows = [...rows].sort((a, b) => (a[key] - b[key]) * (ascending ? 1 : -1)); return q; },
      limit(n) { rows = rows.slice(0, n); return q; },
      maybeSingle() { return Promise.resolve({ data: rows[0] ?? null, error: null }); },
      then(resolve, reject) { return Promise.resolve({ data: rows, error: null }).then(resolve, reject); },
    };
    return q;
  } };
}
const snapshot = (version_id, content) => [
  { version_id, path: "app.js", content },
  { version_id, path: "styles.css", content: "unchanged" },
];
const version = (id, version_number) => ({ id, version_number, project_id: "p", description: `Build ${version_number}` });
const live = (content) => snapshot("unused", content).map((f) => ({ ...f, project_id: "p" }));

describe("saved build changes", () => {
  it("shows only the first build's actual edits, not every pre-existing file as created", async () => {
    const result = await loadBuildChanges(client({ project_versions: [version("v1", 1)], project_version_files: snapshot("v1", "original"), project_files: live("first edit") }), "p");
    expect(result.files).toEqual([{ path: "app.js", before: "original", after: "first edit", type: "UPDATE_FILE" }]);
  });
  it("matches an earlier selected build to its next snapshot, not its predecessor or live files", async () => {
    const result = await loadBuildChanges(client({ project_versions: [version("v1", 1), version("v2", 2), version("v3", 3)], project_version_files: [...snapshot("v1", "original"), ...snapshot("v2", "first edit"), ...snapshot("v3", "second edit")], project_files: live("third edit") }), "p", "v2");
    expect(result.versionId).toBe("v2");
    expect(result.files).toEqual([{ path: "app.js", before: "first edit", after: "second edit", type: "UPDATE_FILE" }]);
  });
  it("uses live saved files for the newest build after reopening", async () => {
    const result = await loadBuildChanges(client({ project_versions: [version("v1", 1), version("v2", 2)], project_version_files: [...snapshot("v1", "original"), ...snapshot("v2", "first edit")], project_files: [...live("second edit"), { project_id: "p", path: "new.js", content: "new" }].filter((r) => r.path !== "styles.css") }), "p");
    expect(result.versionId).toBe("v2");
    expect(result.files).toEqual([
      { path: "app.js", before: "first edit", after: "second edit", type: "UPDATE_FILE" },
      { path: "styles.css", before: "unchanged", after: "", type: "DELETE_FILE" },
      { path: "new.js", before: "", after: "new", type: "CREATE_FILE" },
    ]);
  });
  it("does not return another project's version", async () => {
    const result = await loadBuildChanges(client({ project_versions: [{ ...version("other", 1), project_id: "other" }] }), "p", "other");
    expect(result.files).toEqual([]);
    expect(result.versionId).toBeNull();
  });
});