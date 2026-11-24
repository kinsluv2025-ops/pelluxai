import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

function redirectOptions(file, params = {}) {
  let route;
  const source = readFileSync(new URL(file, import.meta.url), "utf8")
    .replace(/^import .*;\n/m, "")
    .replace("export const Route", "const Route");
  runInNewContext(source, {
    createFileRoute: () => (options) => { route = options; },
    redirect: (options) => options,
  });
  assert.ok(route);
  try {
    route.beforeLoad({ params, location: { search: { source: "email" }, hash: "changes" } });
    assert.fail("The old URL must redirect");
  } catch (result) {
    assert.equal(result.statusCode, 301);
    assert.equal(result.replace, true);
    assert.equal(result.search.source, "email");
    assert.equal(result.hash, "changes");
    return result;
  }
}

test("/projects permanently redirects to /build", () => {
  assert.equal(redirectOptions("../routes/projects/index.tsx").to, "/build");
});

test("an old project link keeps the same project ID", () => {
  const id = "a3fc97ef-059c-451a-ac0f-61cdb2011037";
  const result = redirectOptions("../routes/projects/$id.tsx", { id });
  assert.equal(result.to, "/build/$id");
  assert.equal(result.params.id, id);
});