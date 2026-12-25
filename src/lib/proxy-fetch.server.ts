// Minimal HTTPS-over-HTTP-proxy (CONNECT) client so LBank calls can leave from a
// whitelisted static IP. Uses Cloudflare sockets in production and Node net/tls in dev.

export type ProxyConfig = { host: string; port: number; user?: string | undefined; pass?: string | undefined };

/** Parses "http://user:pass@host:port", "user:pass@host:port", "host:port" or "host:port:user:pass". */
/** Blocks internal/private destinations so a saved proxy can only point at a public proxy server. */
export function isPublicProxyHost(host: string, port: number): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (!Number.isInteger(port) || port < 1 || port > 65535) return false;
  if (!h || h.length > 253 || !/^[a-z0-9.\-:]+$/.test(h)) return false;
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return false;
  if (h.includes(":")) return false; // no raw IPv6 literals (covers ::1, fc00::/7, fe80::/10, mapped v4)
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if ([m[1], m[2], m[3], m[4]].some((x) => Number(x) > 255)) return false;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    return true;
  }
  if (/^\d+$/.test(h.replace(/\./g, ""))) return false; // odd numeric forms
  return h.includes(".");
}

export function parseProxy(raw: string | undefined | null): ProxyConfig | null {
  const cfg = parseProxyRaw(raw);
  return cfg && isPublicProxyHost(cfg.host, cfg.port) ? cfg : null;
}

function parseProxyRaw(raw: string | undefined | null): ProxyConfig | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  const parts = s.replace(/^https?:\/\//i, "").split(":");
  if (!s.includes("@") && parts.length === 4 && /^\d+$/.test(parts[1] ?? "")) {
    return { host: parts[0]!, port: Number(parts[1]), user: parts[2], pass: parts[3] };
  }
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(s) ? s : `http://${s}`);
    const explicit = s.replace(/^[a-z]+:\/\//i, "").split("@").pop()!.match(/:(\d+)\/?$/)?.[1];
    const port = Number(u.port || explicit);
    if (!u.hostname || !port) return null;
    return { host: u.hostname, port, user: u.username ? decodeURIComponent(u.username) : undefined, pass: u.password ? decodeURIComponent(u.password) : undefined };
  } catch {
    return null;
  }
}

type Duplex = { write(b: Uint8Array): Promise<void>; read(): Promise<Uint8Array | null>; close(): void; why?: () => Promise<string> };

const enc = new TextEncoder();
const dec = new TextDecoder();

function concat(a: Uint8Array, b: Uint8Array) {
  const m = new Uint8Array(a.length + b.length);
  m.set(a);
  m.set(b, a.length);
  return m;
}
function headerEnd(b: Uint8Array) {
  for (let i = 0; i + 3 < b.length; i++) if (b[i] === 13 && b[i + 1] === 10 && b[i + 2] === 13 && b[i + 3] === 10) return i;
  return -1;
}

function nodeDuplex(sock: any): Duplex {
  const queue: (Uint8Array | null)[] = [];
  let waiter: ((v: Uint8Array | null) => void) | null = null;
  const push = (v: Uint8Array | null) => (waiter ? (waiter(v), (waiter = null)) : queue.push(v));
  sock.on("data", (d: Uint8Array) => push(new Uint8Array(d)));
  sock.on("end", () => push(null));
  sock.on("close", () => push(null));
  sock.on("error", () => push(null));
  return {
    write: (b) => new Promise((res, rej) => sock.write(b, (e: unknown) => (e ? rej(e) : res()))),
    read: () => (queue.length ? Promise.resolve(queue.shift()!) : new Promise((res) => (waiter = res))),
    close: () => sock.destroy(),
  };
}

/** Nothing reached the destination yet, so the same request can safely be sent again. */
const TUNNEL_CLOSED = "proxy closed the connection before opening the tunnel";
const retryable = (message: string) => Object.assign(new Error(message), { beforeTunnel: true });

async function readHead(d: Duplex, buf: Uint8Array, closed: (cause?: unknown) => Error) {
  while (headerEnd(buf) < 0) {
    let cause: unknown;
    const c = await d.read().catch((e) => { cause = e; return null; });
    if (!c) throw closed(cause);
    buf = concat(buf, c);
    if (buf.length > 65536) throw new Error("proxy header too large");
  }
  const i = headerEnd(buf);
  return { head: dec.decode(buf.slice(0, i)), rest: buf.slice(i + 4) };
}

function connectRequest(p: ProxyConfig, host: string, port: number) {
  const auth = p.user ? `Proxy-Authorization: Basic ${btoa(`${p.user}:${p.pass ?? ""}`)}\r\n` : "";
  // Same tunnel request as the original Giftedone runner, keep-alive header included.
  return enc.encode(`CONNECT ${host}:${port} HTTP/1.1\r\nHost: ${host}:${port}\r\n${auth}Proxy-Connection: keep-alive\r\n\r\n`);
}

function checkConnect(head: string) {
  const code = head.match(/^HTTP\/\d\.\d\s+(\d+)/)?.[1];
  if (code === "407") throw new Error("proxy rejected the username or password (407)");
  if (code !== "200") throw new Error(`proxy refused the tunnel (${(head.split("\r\n")[0] ?? "").slice(0, 80)})`);
}

async function openTunnel(p: ProxyConfig, host: string, port: number): Promise<Duplex> {
  let cf: any = null;
  try {
    cf = await import("cloudflare:sockets");
  } catch { /* not on workerd */ }
  if (cf?.connect) {
    // The hosting runtime's own TLS upgrade drops every link made through a proxy tunnel (measured on the live
    // site), so the socket stays plain and TLS 1.3 runs in app code, verified against the bundled public roots.
    const sock = cf.connect({ hostname: p.host, port: p.port }, { secureTransport: "off" });
    // Tell "the proxy server never answered" apart from "it answered and hung up".
    const unreachable = () => { try { sock.close(); } catch { /* ignore */ } throw retryable("could not reach the proxy server"); };
    if (sock.opened) await Promise.race([sock.opened, new Promise((_, rej) => setTimeout(rej, 8000))]).catch(unreachable);
    const reader = sock.readable.getReader();
    const writer = sock.writable.getWriter();
    const plain: Duplex = { write: (b) => writer.write(b), read: async () => { const { value, done } = await reader.read(); return done ? null : value; }, close: () => {} };
    let rest: Uint8Array;
    try {
      await plain.write(connectRequest(p, host, port));
      const answer = await readHead(plain, new Uint8Array(), () => retryable(TUNNEL_CLOSED));
      checkConnect(answer.head);
      rest = answer.rest;
    } catch (e) {
      try { sock.close(); } catch { /* ignore */ }
      throw (e as any)?.beforeTunnel || /^proxy (rejected|refused)/.test(String((e as any)?.message)) ? e : retryable(TUNNEL_CLOSED);
    }
    let buf = rest, ended = false;
    // Hands the TLS code exactly n bytes; mode 1 is "peek" (look without taking).
    const take = async (n: number, mode?: number) => {
      while (buf.length < n && !ended) {
        const c = await plain.read().catch(() => null);
        if (!c) ended = true; else buf = concat(buf, c);
      }
      if (buf.length < n) return undefined;
      const out = buf.slice(0, n);
      if (mode !== 1) buf = buf.slice(n);
      return out;
    };
    let sent: Promise<void> = Promise.resolve();
    let sendError: unknown;
    const send = (d: Uint8Array) => { sent = sent.then(() => writer.write(d)).catch((e) => { sendError ??= e; }); };
    const { startTls } = await import("subtls");
    const { TLS_ROOTS_PEM } = await import("./tls-roots.server");
    const close = () => { try { sock.close(); } catch { /* ignore */ } };
    let tls: Awaited<ReturnType<typeof startTls>>;
    try { tls = await startTls(host, TLS_ROOTS_PEM, take, send); } catch (e) {
      close();
      // Handshake errors describe the certificate or protocol step only; they never hold the proxy sign-in.
      throw new Error(`the proxy opened the tunnel, but the secure connection to ${host} could not be set up (${String((e as any)?.message ?? "unknown").replace(/\s+/g, " ").slice(0, 80)})`);
    }
    return {
      write: async (b) => { await tls.write(b); await sent; if (sendError) throw sendError; },
      read: async () => (await tls.read()) ?? null,
      close,
    };
  }
  const net: any = await import("node:net");
  const tlsMod: any = await import("node:tls");
  const raw = net.connect({ host: p.host, port: p.port });
  await new Promise<void>((res, rej) => { raw.once("connect", res); raw.once("error", rej); setTimeout(rej, 8000); }).catch(() => { raw.destroy(); throw retryable("could not reach the proxy server"); });
  let buf = new Uint8Array();
  raw.write(connectRequest(p, host, port));
  while (headerEnd(buf) < 0) {
    const chunk: Uint8Array = await new Promise((res, rej) => { raw.once("data", (d: Uint8Array) => res(new Uint8Array(d))); raw.once("error", rej); raw.once("close", () => rej(retryable(TUNNEL_CLOSED))); });
    buf = concat(buf, chunk);
  }
  checkConnect(dec.decode(buf.slice(0, headerEnd(buf))));
  raw.removeAllListeners();
  const tls = tlsMod.connect({ socket: raw, servername: host });
  await new Promise<void>((res, rej) => { tls.once("secureConnect", res); tls.once("error", rej); });
  return nodeDuplex(tls);
}

function dechunk(b: Uint8Array) {
  let out = new Uint8Array();
  let i = 0;
  while (i < b.length) {
    let e = i;
    while (e + 1 < b.length && !(b[e] === 13 && b[e + 1] === 10)) e++;
    const size = parseInt((dec.decode(b.slice(i, e)).split(";")[0] ?? "").trim(), 16);
    if (!Number.isFinite(size) || size === 0) break;
    out = concat(out, b.slice(e + 2, e + 2 + size));
    i = e + 2 + size + 2;
  }
  return out;
}

/** Sends one HTTPS request through the proxy and returns status + body text. */
export async function proxyRequest(proxy: ProxyConfig, url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}, timeoutMs = 15000) {
  const u = new URL(url);
  const port = u.port ? Number(u.port) : 443;
  const run = async () => {
    // A tunnel that never opened sent nothing to the destination, so opening it again cannot repeat a request.
    let d: Duplex | null = null;
    for (let attempt = 1; !d; attempt++) {
      try { d = await openTunnel(proxy, u.hostname, port); } catch (e: any) {
        if (!e?.beforeTunnel || attempt >= 3) throw e?.beforeTunnel ? new Error(`${e.message} (tried ${attempt} times)`) : e;
        await new Promise((res) => setTimeout(res, 250 * attempt));
      }
    }
    try {
      const body = init.body ?? "";
      const headers: Record<string, string> = { Host: u.hostname, "User-Agent": "pellux/1.0", Accept: "*/*", Connection: "close", ...(init.headers ?? {}) };
      if (body) headers["Content-Length"] = String(enc.encode(body).length);
      let req = `${(init.method ?? "GET").toUpperCase()} ${u.pathname}${u.search} HTTP/1.1\r\n`;
      for (const [k, v] of Object.entries(headers)) req += `${k}: ${v}\r\n`;
      // Past this point the tunnel is open: a failure here is the secure link to the destination, not the proxy sign-in.
      const afterTunnel = (cause?: unknown) => {
        // Transport errors name the handshake step only; they never contain the proxy sign-in or the request.
        const why = cause instanceof Error && cause.message ? ` (${cause.message.replace(/\s+/g, " ").slice(0, 80)})` : "";
        return new Error(`the proxy opened the tunnel, but the secure connection to ${u.hostname} closed before it answered${why}`);
      };
      const tunnel = d;
      const dropped = async (cause?: unknown) => afterTunnel(cause instanceof Error && cause.message ? cause : new Error((await tunnel.why?.()) || ""));
      try { await d.write(enc.encode(`${req}\r\n${body}`)); } catch (e) { throw await dropped(e); }
      let answer;
      try { answer = await readHead(d, new Uint8Array(), (cause) => Object.assign(new Error("dropped"), { cause })); } catch (e: any) { throw await dropped(e?.cause); }
      const { head, rest } = answer;
      const status = Number(head.match(/^HTTP\/\d\.\d\s+(\d+)/)?.[1] ?? 0);
      const len = Number(head.match(/\r\ncontent-length:\s*(\d+)/i)?.[1] ?? NaN);
      const chunked = /\r\ntransfer-encoding:[^\r]*chunked/i.test(head);
      let buf = rest;
      while (!(Number.isFinite(len) && buf.length >= len)) {
        const c = await d.read();
        if (!c) break;
        buf = concat(buf, c);
        if (chunked && dec.decode(buf.slice(-7)).includes("0\r\n\r\n")) break;
      }
      const bytes = chunked ? dechunk(buf) : Number.isFinite(len) ? buf.slice(0, len) : buf;
      return { status, text: dec.decode(bytes) };
    } finally {
      d.close();
    }
  };
  return await Promise.race([
    run(),
    new Promise<never>((_, rej) => setTimeout(() => rej(Object.assign(new Error("request timed out"), { name: "TimeoutError" })), timeoutMs)),
  ]);
}
