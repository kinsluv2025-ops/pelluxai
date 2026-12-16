import { describe, expect, it } from "vitest";
import { compileProject } from "./browser-compiler";

describe("transferred project media", () => {
  function mediaModule(path, content) {
    const result = compileProject([
      { path: "src/main.tsx", content: `import media from "./${path}"; console.log(media);` },
      { path: `src/${path}`, content },
    ]);
    if ("error" in result) throw new Error(result.error);
    const imports = JSON.parse(result.html.match(/<script type="importmap">(.*?)<\/script>/)[1]).imports;
    return decodeURIComponent(imports["@pellux-src/src/main.tsx"].split(",").slice(1).join(","));
  }
  it("keeps transferred HTTPS image addresses instead of replacing them with empty images", () => {
    const url = "https://pelluxai.com/__l5e/assets-v1/example/logo.png";
    const module = mediaModule("logo.png", url);
    expect(decodeURIComponent(module)).toContain(url);
  });
  it("retains pointer objects so video imports can read their url", () => {
    const pointer = { version: 1, url: "https://pelluxai.com/__l5e/assets-v1/example/clip.mp4" };
    const module = mediaModule("clip.mp4.asset.json", JSON.stringify(pointer));
    expect(decodeURIComponent(module)).toContain(JSON.stringify(pointer));
  });
});

function compileCss(css, dependencies = {}) {
  const result = compileProject([
    { path: "index.html", content: '<html><head></head><body><script type="module" src="/src/main.tsx"></script></body></html>' },
    { path: "src/main.tsx", content: 'import "./styles.css";' },
    { path: "src/styles.css", content: css },
    { path: "package.json", content: JSON.stringify({ dependencies }) },
  ]);
  if ("error" in result) throw new Error(result.error);
  const mapText = result.html.match(/<script type="importmap">(.*?)<\/script>/)?.[1];
  if (!mapText) throw new Error("Missing preview import map");
  const map = JSON.parse(mapText);
  const url = map.imports["@pellux-src/src/styles.css"];
  if (!url) throw new Error("Missing stylesheet module");
  return decodeURIComponent(url.slice(url.indexOf(",") + 1));
}

describe("preview stylesheet delivery", () => {
  it("delivers ordinary project CSS without requiring a Tailwind engine", () => {
    const module = compileCss("header { display: flex; } .button { border-radius: 6px; }");
    expect(module).not.toContain('setAttribute("type","text/tailwindcss")');
    expect(module).toContain("document.head.appendChild(s)");
  });

  it("does not make plain CSS engine-dependent just because Tailwind is installed", () => {
    const module = compileCss("header { display: flex; }", { tailwindcss: "^4.0.0" });
    expect(module).not.toContain('setAttribute("type","text/tailwindcss")');
  });

  it("passes actual Tailwind source to the engine", () => {
    const module = compileCss('@import "tailwindcss"; @theme { --color-brand: green; }', { tailwindcss: "^4.0.0" });
    expect(module).toContain('setAttribute("type","text/tailwindcss")');
  });
});