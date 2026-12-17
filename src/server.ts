import "./lib/error-capture";

import { consumeLastCapturedError, isConnectionAbort } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response, request: Request): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  const capturedError = consumeLastCapturedError();
  if (request.signal.aborted || isConnectionAbort(capturedError)) {
    return new Response(null, { status: 499 });
  }
  console.error(capturedError ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      // ai.gateway.pelluxai.com/v1/* is the OpenAI-compatible Pellux AI Gateway.
      const u = new URL(request.url);
      if (/^ai\.gateway\.pelluxai\.(com|app)$/.test(u.hostname) && u.pathname.startsWith("/v1/")) {
        u.pathname = "/api/public" + u.pathname;
        request = new Request(u.toString(), request);
      }
      // Cloudflare Workers forward custom domains as pelluxai.com/__cd/<host>/<path>,
      // because the hosting edge strips forwarding headers. Restore the path and
      // carry the host as the usual (still untrusted) forwarding header.
      const cd = /^\/__cd\/([a-z0-9.-]{1,253})(\/.*)?$/i.exec(u.pathname);
      // The main site and builder live on pelluxai.com only: the bare publish
      // domain (pelluxai.app / www) sends visitors there, however it arrives.
      const { publishDomainRedirect } = await import("./lib/site");
      const cdOnMain = cd && /^(www\.)?pelluxai\.com$/.test(u.hostname);
      const toMain = publishDomainRedirect(u.hostname, u.pathname + u.search)
        ?? (cdOnMain ? publishDomainRedirect(cd[1] ?? "", (cd[2] || "/") + u.search) : null);
      if (toMain) {
        return new Response(null, { status: request.method === "GET" || request.method === "HEAD" ? 301 : 308, headers: { location: toMain, "cache-control": "no-store" } });
      }
      if (cdOnMain) {
        u.pathname = cd[2] || "/";
        const headers = new Headers(request.headers);
        headers.set("x-custom-domain", (cd[1] ?? "").toLowerCase());
        headers.delete("x-forwarded-host");
        request = new Request(u.toString(), new Request(request, { headers }));
      }
      const { serveCustomDomain } = await import("./lib/custom-domain-host.server");
      // A failure here must not break the page, but it must stay visible: a
      // silently swallowed error looks exactly like "the request was not for a
      // custom domain", which is what made a production outage undiagnosable.
      const custom = await serveCustomDomain(request).catch((error) => {
        console.error("custom-domain host failed", error);
        return null;
      });
      if (custom) return custom;
      const handler = await getServerEntry();
      const { requestCtx } = await import("./lib/background.server");
      const response = await requestCtx.run((ctx ?? {}) as { waitUntil?: (p: Promise<unknown>) => void }, () => handler.fetch(request, env, ctx));
      return await normalizeCatastrophicSsrResponse(response, request);
    } catch (error) {
      // The visitor navigated away or reloaded mid-request: the connection is
      // gone, so there is nothing to render and nothing to report.
      if (isConnectionAbort(error) || request.signal.aborted) {
        return new Response(null, { status: 499 });
      }
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
