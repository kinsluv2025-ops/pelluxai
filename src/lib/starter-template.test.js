import { describe, expect, it } from "vitest";
import { starterFiles } from "./starter-template";
import { detectBuildProject } from "./project-build-detect";
import { checkSyntax } from "./code-syntax";

const files = starterFiles("82675c6e-63d1-480f-9cff-1d4b8eeebf92", "Demo");
const get = (p) => files.find((f) => f.path === p)?.content ?? "";

describe("standard starter", () => {
  it("uses the owner's package list", () => {
    const pkg = JSON.parse(get("package.json"));
    expect(pkg.name).toBe("pellux-app");
    expect(pkg.scripts).toEqual({ dev: "vite", build: "tsc -b && vite build", preview: "vite preview" });
    expect(pkg.dependencies).toEqual({ react: "^18.3.1", "react-dom": "^18.3.1", "react-router-dom": "^6.26.2", "@supabase/supabase-js": "^2.45.4" });
    expect(pkg.devDependencies).toEqual({ "@types/react": "^18.3.5", "@types/react-dom": "^18.3.0", "@vitejs/plugin-react": "^4.3.1", autoprefixer: "^10.4.20", postcss: "^8.4.45", tailwindcss: "^3.4.10", typescript: "^5.5.3", vite: "^5.4.2" });
  });
  it("serves on all addresses at port 5173", () => {
    expect(get("vite.config.ts")).toContain("server: { host: '0.0.0.0', port: 5173, strictPort: true }");
  });
  it("reads the backend address and key from the environment", () => {
    const c = get("src/lib/supabase.ts");
    expect(c).toContain("const url = " + "import.meta" + ".env.VITE_SUPABASE_URL;");
    expect(c).toContain("const key = " + "import.meta" + ".env.VITE_SUPABASE_ANON_KEY;");
    expect(c).not.toMatch(/https:\/\/[a-z0-9]{20}\.supabase\.co|sb_publishable_|eyJ/);
  });
  it("is a complete, valid React project", () => {
    expect(detectBuildProject(files)).toBe("React");
    for (const f of files) expect(checkSyntax(f.path, f.content), f.path).toBeFalsy();
    expect(new Set(files.map((f) => f.path)).size).toBe(files.length);
  });
});
