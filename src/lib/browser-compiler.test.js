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
describe("server-only code in full-stack projects", () => {
  function modules(files, dependencies = { "@tanstack/react-start": "1.0.0" }) {
    const result = compileProject([{ path: "package.json", content: JSON.stringify({ dependencies }) }, ...files]);
    if ("error" in result) throw new Error(result.error);
    const imports = JSON.parse(result.html.match(/<script type="importmap">(.*?)<\/script>/)[1]).imports;
    const read = (path) => decodeURIComponent(imports["@pellux-src/" + path].split(",").slice(1).join(","));
    return { imports, read };
  }
  const main = { path: "src/main.tsx", content: 'import { play } from "./lib/game.functions"; import { Route } from "./routes/mcp"; import { deal } from "./lib/cards.server"; console.log(play, Route, deal);' };
  const files = [
    main,
    { path: "src/lib/game.functions.ts", content: 'import { createServerFn } from "@tanstack/react-start";\nimport crypto from "crypto";\nimport { deal } from "./cards.server";\nexport const play = createServerFn({ method: "POST" }).handler(async () => deal(crypto.randomUUID()));' },
    { path: "src/lib/cards.server.ts", content: 'import postgres from "postgres";\nexport type Card = string;\nexport async function deal(id: string) { return postgres(id); }\nexport default deal;' },
    { path: "src/routes/mcp.ts", content: 'import { createFileRoute } from "@tanstack/react-router";\nimport mcp from "@lovable.dev/mcp-js";\nexport const Route = createFileRoute("/mcp")({ server: { handlers: { ANY: mcp } } });' },
  ];
  it("keeps server packages out of the preview while keeping every imported name", () => {
    const { imports, read } = modules(files);
    expect(Object.keys(imports)).not.toContain("postgres");
    expect(Object.keys(imports)).not.toContain("crypto");
    expect(Object.keys(imports)).not.toContain("@lovable.dev/mcp-js");
    expect(read("src/lib/game.functions.ts")).toContain("export const play =");
    expect(read("src/lib/cards.server.ts")).toContain("export const deal =");
    expect(read("src/lib/cards.server.ts")).toContain("export default");
    expect(read("src/routes/mcp.ts")).toContain('createFileRoute("/mcp")({})');
  });
  it("leaves page routes and mixed helper files untouched", () => {
    const { read } = modules([
      { path: "src/main.tsx", content: 'import "./routes/index"; import "./lib/mixed.functions";' },
      { path: "src/routes/index.tsx", content: 'import { createFileRoute } from "@tanstack/react-router";\nexport const Route = createFileRoute("/")({ component: () => <p>Home page</p> });' },
      { path: "src/lib/mixed.functions.ts", content: 'import { createServerFn } from "@tanstack/react-start";\nexport const LIMIT = 5;\nexport const load = createServerFn().handler(async () => 1);' },
    ]);
    expect(read("src/routes/index.tsx")).toContain("Home page");
    expect(read("src/lib/mixed.functions.ts")).toContain("LIMIT = 5");
  });
  it("does not change projects without a server", () => {
    const { imports, read } = modules(files, { react: "18.3.1" });
    expect(read("src/lib/cards.server.ts")).toContain("postgres(id)");
    expect(imports["crypto"]).toBe("https://esm.sh/node/crypto.mjs");
  });
  it("applies a stylesheet imported as an address instead of linking to a missing file", () => {
    const { read } = modules([
      { path: "src/main.tsx", content: 'import css from "./styles.css?url"; console.log(css);' },
      { path: "src/styles.css", content: "body{color:red}" },
    ]);
    expect(decodeURIComponent(read("src/main.tsx"))).toContain('export default "";');
    expect(read("src/styles.css")).toContain("color:red");
  });
});
