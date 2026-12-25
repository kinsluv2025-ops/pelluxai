import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';
import { describe, expect, it } from 'vitest';

const raw = readFileSync('src/project-templates/ghd-original-proxy-card.tsx.txt', 'utf8');
const source = raw.replace(/^import .*;\n/gm, '').replaceAll('export default function', 'function').replaceAll('export ', '');
const { proxyFailureReason } = runInNewContext(transformSync(source, { loader: 'tsx', jsxFactory: 'h' }).code + '\n({ proxyFailureReason })');

describe('Giftedone original proxy check', () => {
  it('only calls the read-only proxy check', () => {
    expect(raw.match(/functions\.invoke\(([^)]*)\)/g)).toEqual(["functions.invoke('proxy-ip-check')"]);
    expect(raw).not.toMatch(/\.from\(|\.rpc\(|fetch\(/);
  });
  it('blames the proxy only when the proxy itself failed', () => {
    expect(proxyFailureReason(500)).toContain('Webshare');
    for (const status of [401, 403, 404, 0, 502]) expect(proxyFailureReason(status)).toContain('proxy was not tested');
    expect(proxyFailureReason(401)).toContain('sign in again');
    expect(proxyFailureReason(0)).toContain('could not reach');
    expect(proxyFailureReason(200)).toContain('without a usable address');
  });
});
