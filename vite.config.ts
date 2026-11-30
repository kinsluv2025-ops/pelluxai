// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/tanstack/vite";
import { fileURLToPath } from "node:url";
import type { ConfigEnv } from "vite";

const pelluxConfig = defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  plugins: [mcpPlugin()],
  // Pre-bundle lazily discovered deps so the dev optimizer never swaps chunks mid-load.
  vite: {
    optimizeDeps: {
      include: [
        "jszip", "livekit-client", "@monaco-editor/react", "sucrase",
        "@radix-ui/react-switch", "@radix-ui/react-tabs",
        "@radix-ui/react-collapsible", "@radix-ui/react-dialog",
        "@radix-ui/react-popover", "@radix-ui/react-select",
        "react-markdown", "remark-gfm", "rehype-highlight", "recharts", "shiki",
        "@radix-ui/react-accordion", "@radix-ui/react-dropdown-menu",
        "@radix-ui/react-label", "@radix-ui/react-slot",
        "@lovable.dev/cloud-auth-js", "@lovable.dev/email-js",
        "@lovable.dev/mcp-js/stacks/tanstack", "@react-email/components", "@react-email/render",
        "@supabase/supabase-js", "@tanstack/history", "@tanstack/react-query",
        "@tanstack/router-core", "@tanstack/router-core/isServer",
        "@tanstack/router-core/ssr/client", "@tanstack/router-core/ssr/server",
        "class-variance-authority", "clsx", "h3-v2", "input-otp",
        "lucide-react", "seroval", "sonner", "tailwind-merge", "zod",
      ],
    },
    resolve: {
      tsconfigPaths: true,
      alias: {
        "entities/lib/decode.js": fileURLToPath(new URL("./node_modules/entities/lib/decode.js", import.meta.url)),
        "entities/lib/encode.js": fileURLToPath(new URL("./node_modules/entities/lib/encode.js", import.meta.url)),
        entities: fileURLToPath(new URL("./node_modules/entities", import.meta.url)),
      },
    },
  },
});

export default async (environment: ConfigEnv) => {
  const config = await pelluxConfig(environment);
  return {
    ...config,
    // Native Vite path resolution replaces only this deprecated plugin; preserve all hosting/security plugins.
    plugins: config.plugins?.filter(plugin => !plugin || typeof plugin !== 'object' || !('name' in plugin) || plugin.name !== 'vite-tsconfig-paths'),
  };
};
