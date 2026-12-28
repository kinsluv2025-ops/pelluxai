/** Standard Vite + React + Tailwind + backend-client starter saved into every new blank project. */
export type StarterFile = { path: string; content: string };

const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n";

export const STARTER_PACKAGE = {
  name: "pellux-app",
  private: true,
  version: "0.0.0",
  type: "module",
  engines: { node: ">=22" },
  scripts: { dev: "vite", build: "tsc -b && vite build", preview: "vite preview" },
  dependencies: {
    react: "^18.3.1",
    "react-dom": "^18.3.1",
    "react-router-dom": "^6.26.2",
    "@supabase/supabase-js": "^2.45.4",
  },
  devDependencies: {
    "@types/react": "^18.3.5",
    "@types/react-dom": "^18.3.0",
    "@vitejs/plugin-react": "^4.3.1",
    autoprefixer: "^10.4.20",
    postcss: "^8.4.45",
    tailwindcss: "^3.4.10",
    typescript: "^5.5.3",
    vite: "^5.4.2",
  },
} as const;

const VITE_CONFIG = `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { host: '0.0.0.0', port: 5173, strictPort: true },
});
`;

// Written in two parts so this app's own build never swaps in Pellux's values.
export const ENV = "import.meta" + ".env";

// The client is created only when both values exist, so a project without a backend still opens.
const SUPABASE_CLIENT = `import { createClient } from '@supabase/supabase-js';

const url = ${ENV}.VITE_SUPABASE_URL;
const key = ${ENV}.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(url && key);
export const supabase = isSupabaseConfigured ? createClient(url, key) : null;
`;

const APP = `export default function App() {
  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
      <div className="max-w-md text-center space-y-3">
        <h1 className="text-3xl font-semibold">Your new project</h1>
        <p className="text-zinc-400">Tell Pellux what to build and this page will change.</p>
      </div>
    </main>
  );
}
`;

export function starterFiles(projectId: string, name = "Pellux app"): StarterFile[] {
  const title = name.replace(/[<>&"]/g, "").trim() || "Pellux app";
  return [
    { path: "package.json", content: json(STARTER_PACKAGE) },
    { path: ".nvmrc", content: "22\n" },
    { path: "vite.config.ts", content: VITE_CONFIG },
    { path: "tsconfig.json", content: json({
      compilerOptions: {
        target: "ES2020", useDefineForClassFields: true, lib: ["ES2020", "DOM", "DOM.Iterable"], module: "ESNext",
        skipLibCheck: true, moduleResolution: "bundler", allowImportingTsExtensions: true, isolatedModules: true,
        moduleDetection: "force", noEmit: true, jsx: "react-jsx", strict: true,
      },
      include: ["src"],
    }) },
    { path: "tailwind.config.js", content: `/** @type {import('tailwindcss').Config} */\nexport default {\n  content: ['./index.html', './src/**/*.{ts,tsx}'],\n  theme: { extend: {} },\n  plugins: [],\n};\n` },
    { path: "postcss.config.js", content: `export default {\n  plugins: { tailwindcss: {}, autoprefixer: {} },\n};\n` },
    { path: "index.html", content: `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>${title}</title>\n    <script src="https://pelluxai.app/pellux-auth.js" data-project="${projectId}"></script>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.tsx"></script>\n  </body>\n</html>\n` },
    { path: "src/vite-env.d.ts", content: `/// <reference types="vite/client" />\n` },
    { path: "src/main.tsx", content: `import { StrictMode } from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from './App';\nimport './index.css';\n\ncreateRoot(document.getElementById('root')!).render(\n  <StrictMode>\n    <App />\n  </StrictMode>,\n);\n` },
    { path: "src/index.css", content: `@tailwind base;\n@tailwind components;\n@tailwind utilities;\n` },
    { path: "src/App.tsx", content: APP },
    { path: "src/lib/supabase.ts", content: SUPABASE_CLIENT },
  ];
}
