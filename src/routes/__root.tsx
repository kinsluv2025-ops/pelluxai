import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Toaster } from "@/components/ui/sonner";
import { VisitTracker } from "@/components/visit-tracker";
import { Button } from "@/components/ui/button";
import { isModuleLoadError, recoverModuleLoad } from "@/lib/module-load-recovery";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  const moduleFailed = isModuleLoadError(error);
  useEffect(() => {
    if (isModuleLoadError(error) && recoverModuleLoad(window)) return;
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {moduleFailed ? "Pellux AI was just updated" : "This page didn't load"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {moduleFailed ? "Reload to continue." : "Something went wrong on our end. You can try refreshing or head back home."}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button
            onClick={() => {
              if (isModuleLoadError(error)) {
                window.location.reload();
                return;
              }
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {moduleFailed ? "Reload" : "Try again"}
          </Button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "google-site-verification", content: "rfh5tjtCgr05j4QGNUDpvfQMrcMwvWQejFLpry0L3v0" },
      { title: "Pellux AI — Multimodal AI Workspace" },
      { name: "description", content: "One secure workspace for AI chat, images, video and code." },
      { property: "og:site_name", content: "Pellux AI" },
      { property: "og:type", content: "website" },
      { property: "og:title", content: "Pellux AI — Multimodal AI Workspace" },
      {
        property: "og:description",
        content: "One secure workspace for AI chat, images, video and code.",
      },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

// Runs before any app module, so a failed entry/chunk download (common right after an
// update) reloads once instead of leaving a blank page, then offers a visible Reload.
const EARLY_MODULE_RECOVERY = `(function(){var K="pellux-chunk-reload",U="_pellux_reload",C=60000;
function bad(m){return /Importing a module script failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Unable to preload CSS|Loading (?:chunk|CSS chunk) .+ failed/i.test(String(m||""))}
function banner(){if(document.getElementById("pellux-reload-banner")||!document.body)return;var d=document.createElement("div");d.id="pellux-reload-banner";d.setAttribute("role","alert");d.style.cssText="position:fixed;inset:auto 16px 16px 16px;z-index:2147483647;padding:14px 16px;border-radius:12px;background:#111;color:#fff;font:14px system-ui;display:flex;gap:12px;align-items:center;justify-content:space-between";d.innerHTML="<span>Pellux AI was just updated. Reload to continue.</span>";var b=document.createElement("button");b.textContent="Reload";b.style.cssText="background:#fff;color:#111;border:0;border-radius:8px;padding:8px 14px;font-weight:600";b.onclick=function(){var u=new URL(location.href);u.searchParams.delete(U);location.replace(u.href)};d.appendChild(b);document.body.appendChild(d)}
var done=0;function recover(){window.__pelluxModuleFailed=true;banner();if(done)return false;if(!document.body){addEventListener("DOMContentLoaded",recover,{once:true});return false}done=1;var u=new URL(location.href),last=Number(u.searchParams.get(U)||0),now=Date.now(),ok=true;try{var s=sessionStorage.getItem(K);if(s!=="1")last=Math.max(last,Number(s)||0);if(!(last&&now-last<C))sessionStorage.setItem(K,String(now))}catch(e){ok=false}
if(last&&now-last<C)return false;
setTimeout(function(){if(ok)location.reload();else{u.searchParams.set(U,String(now));location.replace(u.href)}},1500);return true}
window.__pelluxRecoverModule=recover;
addEventListener("error",function(e){var t=e.target;if((t&&t.tagName==="SCRIPT"&&t.type==="module")||bad(e.error&&e.error.message||e.message))recover()},true);
addEventListener("unhandledrejection",function(e){if(bad(e.reason&&e.reason.message||e.reason))recover()});
addEventListener("vite:preloadError",function(e){e.preventDefault();recover()});
function blank(){var b=document.body;if(!b)return true;var t=(b.innerText||"").replace(/Pellux AI was just updated\. Reload to continue\.|Reload/g,"").trim();return t.length<2}
// Only real evidence raises the bar: an actual module/chunk load failure, or a screen that
// stays empty across several checks. A page that is merely slow, or that never reports
// "ready", must not show it — that was the false alarm on healthy projects like LuxMail.
var n=0,empty=0,w=setInterval(function(){n++;if(blank())empty++;else empty=0;if(window.__pelluxModuleFailed||empty>=3){banner()}else{var e=document.getElementById("pellux-reload-banner");if(e&&!window.__pelluxModuleFailed)e.remove()}if(n>=12&&!window.__pelluxModuleFailed&&!blank())clearInterval(w)},3000);})();`;

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <script dangerouslySetInnerHTML={{ __html: EARLY_MODULE_RECOVERY }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const ready = useRouterState({ select: (state) => state.status === "idle" && !state.isLoading });
  useEffect(() => {
    // A mounted shell alone cannot establish that the requested page loaded.
    (window as Window & { __pelluxReady?: boolean }).__pelluxReady = ready;
    // Mounting the shell is not proof that the sign-in/chat chunk loaded.
    if (ready && !(window as Window & { __pelluxModuleFailed?: boolean }).__pelluxModuleFailed) {
      document.getElementById("pellux-reload-banner")?.remove();
    }
  }, [ready]);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
      <VisitTracker />
      <Toaster />
    </QueryClientProvider>
  );
}
