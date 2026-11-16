import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, test } from "bun:test";
import { securityScan } from "./project-health.ts";

const source = readFileSync(new URL("./luxmail-security.fixture.js", import.meta.url), "utf8");

function harness(purify) {
  const elements = {
    cFrom: { replaceChildren(...children) { this.children = children; } },
    cm: { classList: { add() {} } },
  };
  const context = {
    DOMPurify: purify,
    document: { addEventListener() {}, createElement: () => ({}) },
    $: (id) => elements[id],
    S: { boxes: [], cur: "" },
    dedupeSelectOptions() {},
  };
  runInNewContext(source, context);
  return { context, elements };
}

describe("Luxmail HTML safety", () => {
  test("renderer inserts only the sanitizer fragment without allowing event attributes", () => {
    const fragment = {};
    let config;
    const { context } = harness({ sanitize(_html, options) { config = options; return fragment; } });
    let inserted;
    context.setHtml({ replaceChildren(value) { inserted = value; }, querySelectorAll: () => [] }, '<img onerror="attack()">');
    expect(inserted).toBe(fragment);
    expect(config.RETURN_DOM_FRAGMENT).toBe(true);
    expect(config.ADD_ATTR).toBeUndefined();
    expect(config.FORBID_TAGS).toContain("script");
  });
  test("missing sanitizer fails closed to plain text", () => {
    const { context } = harness(undefined);
    const target = {};
    context.setHtml(target, '<img onerror="attack()">');
    expect(target.textContent).toBe('<img onerror="attack()">');
    expect(target.innerHTML).toBeUndefined();
  });
  test("sender addresses become text options and preserve selection without HTML parsing", () => {
    const { context, elements } = harness(undefined);
    const malicious = '"><img src=x onerror="attack()">';
    context.S.boxes = [{ addr: malicious }, { addr: "real@example.com" }, { addr: "real@example.com" }];
    context.S.cur = "real@example.com";
    context.openC();
    expect(elements.cFrom.children.length).toBe(2);
    expect(elements.cFrom.children[0].textContent).toBe(malicious);
    expect(elements.cFrom.children[0].value).toBe(malicious);
    expect(elements.cFrom.children[1].selected).toBe(true);
  });
  test("both repaired insertion points pass the same project security scan", () => {
    expect(securityScan([{ path: "index.html", content: source }], true)).toEqual([]);
  });
});