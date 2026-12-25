// Temporary diagnosis: tries several ways of opening a secure link through the saved proxy and logs which work.
// Every attempt only reads LBank's public clock; nothing is signed, ordered or changed.
import type { ProxyConfig } from "./proxy-fetch.server";
import { TLS_ROOTS_PEM } from "./tls-roots.server";

const enc = new TextEncoder();
const dec = new TextDecoder();
const GET = (host: string) => enc.encode(`GET /v2/timestamp.do HTTP/1.1\r\nHost: ${host}\r\nUser-Agent: pellux/1.0\r\nAccept: */*\r\nConnection: close\r\n\r\n`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function readSome(reader: any, until: (s: string) => boolean) {
  let text = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return { text, closed: true };
    text += dec.decode(value, { stream: true });
    if (until(text)) return { text, closed: false };
  }
}

type Variant = { via: "connect" | "socks5"; host: string; tls: "native" | "subtls"; delay?: number; halfOpen?: boolean; bare?: boolean; transport?: "off" | "starttls" };

async function attempt(cf: any, p: ProxyConfig, v: Variant): Promise<string> {
  const sock = cf.connect({ hostname: p.host, port: p.port }, { secureTransport: v.transport ?? "starttls", allowHalfOpen: v.halfOpen === true });
  let why = "";
  try {
    const w = sock.writable.getWriter();
    const r = sock.readable.getReader();
    if (v.via === "connect") {
      const auth = p.user ? `Proxy-Authorization: Basic ${btoa(`${p.user}:${p.pass ?? ""}`)}\r\n` : "";
      await w.write(enc.encode(`CONNECT ${v.host}:443 HTTP/1.1\r\nHost: ${v.host}:443\r\n${auth}${v.bare ? "" : "Proxy-Connection: keep-alive\r\n"}\r\n`));
      const head = await readSome(r, (s) => s.includes("\r\n\r\n"));
      if (!/^HTTP\/\d\.\d 200/.test(head.text)) return `tunnel refused (${head.closed ? "closed" : head.text.slice(0, 20)})`;
    } else {
      const one = async () => { const { value, done } = await r.read(); return done ? null : (value as Uint8Array); };
      await w.write(new Uint8Array([5, 1, 2]));
      const m = await one();
      if (!m || m[1] !== 2) return "socks: no password method";
      const u = enc.encode(p.user ?? ""), pw = enc.encode(p.pass ?? "");
      await w.write(new Uint8Array([1, u.length, ...u, pw.length, ...pw]));
      const a = await one();
      if (!a || a[1] !== 0) return "socks: sign-in refused";
      const h = enc.encode(v.host);
      await w.write(new Uint8Array([5, 1, 0, 3, h.length, ...h, 1, 187]));
      const c = await one();
      if (!c || c[1] !== 0) return `socks: connect refused (${c ? c[1] : "closed"})`;
    }
    if (v.delay) await sleep(v.delay);
    if (v.tls === "native") {
      w.releaseLock(); r.releaseLock();
      const tls = sock.startTls({ expectedServerHostname: v.host });
      const note = (e: any) => { why ||= String(e?.message ?? e).slice(0, 60); };
      Promise.resolve(tls.closed).then(() => {}, note);
      Promise.resolve(tls.opened).then(() => {}, note);
      const tw = tls.writable.getWriter();
      const tr = tls.readable.getReader();
      await tw.write(GET(v.host));
      const res = await readSome(tr, (s) => s.includes("\r\n\r\n"));
      try { tls.close(); } catch { /* ignore */ }
      if (!res.text) { await sleep(40); return `secure link dropped${why ? ` (${why})` : ""}`; }
      return `ok ${res.text.slice(9, 12)}`;
    }
    const { startTls } = await import("subtls");
    let buf = new Uint8Array(0), ended = false;
    const read = async (n: number, mode?: number) => {
      while (buf.length < n && !ended) {
        const { value, done } = await r.read();
        if (done) { ended = true; break; }
        const m = new Uint8Array(buf.length + value.length); m.set(buf); m.set(value, buf.length); buf = m;
      }
      if (buf.length < n) return undefined;
      const out = buf.slice(0, n);
      if (mode !== 1) buf = buf.slice(n); // 1 = peek: look without taking
      return out;
    };
    let chain: Promise<void> = Promise.resolve();
    const write = (d: Uint8Array) => { chain = chain.then(() => w.write(d)); };
    const t = await startTls(v.host, TLS_ROOTS_PEM, read, write);
    await t.write(GET(v.host));
    const first = await t.read();
    return first ? `ok ${dec.decode(first).slice(9, 12)}` : "secure link dropped";
  } catch (e: any) {
    return `error: ${String(e?.message ?? e).slice(0, 70)}${why ? ` (${why})` : ""}`;
  } finally {
    try { sock.close(); } catch { /* ignore */ }
  }
}

let lastRun = 0;

/** Runs at most once a minute per server instance. Returns a short line per attempt. */
export async function probeProxy(p: ProxyConfig): Promise<Record<string, string> | null> {
  if (Date.now() - lastRun < 55_000) return null;
  lastRun = Date.now();
  let cf: any = null;
  try { cf = await import("cloudflare:sockets"); } catch { return null; }
  if (!cf?.connect) return null;
  const variants: Record<string, Variant> = {
    nativeCom: { via: "connect", host: "api.lbkex.com", tls: "native" },
    nativeInfo: { via: "connect", host: "api.lbank.info", tls: "native" },
    nativeDelay: { via: "connect", host: "api.lbkex.com", tls: "native", delay: 200 },
    nativeHalfOpen: { via: "connect", host: "api.lbkex.com", tls: "native", halfOpen: true },
    nativeBare: { via: "connect", host: "api.lbkex.com", tls: "native", bare: true },
    nativeSocks: { via: "socks5", host: "api.lbkex.com", tls: "native" },
    ownTls: { via: "connect", host: "api.lbank.info", tls: "subtls", transport: "off" },
    ownTlsSocks: { via: "socks5", host: "api.lbank.info", tls: "subtls", transport: "off" },
  };
  const out: Record<string, string> = {};
  for (const [name, v] of Object.entries(variants)) {
    out[name] = await Promise.race([attempt(cf, p, v), sleep(6000).then(() => "timed out")]);
  }
  console.log("[proxy-probe]", JSON.stringify(out));
  return out;
}
