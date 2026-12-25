import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';
import { describe, expect, it } from 'vitest';

const source = readFileSync('src/project-templates/ghd-original-key-status.tsx.txt', 'utf8');
const code = transformSync(source.replace('export default function', 'function'), { loader: 'tsx', jsxFactory: 'h', jsxFragment: 'Fragment' }).code;
const render = runInNewContext(code + '\nSavedKeyStatus', {
  Fragment: 'fragment',
  h: (tag, props, ...children) => ({ tag, props, children }),
});
function text(node) {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node !== 'object') return String(node);
  return node.children.map(text).join(' ');
}
function testids(node, found = []) {
  if (node == null || typeof node !== 'object') return found;
  if (node.props && node.props['data-testid']) found.push(node.props['data-testid']);
  (node.children || []).forEach((child) => testids(child, found));
  return found;
}

const noop = () => {};
const keys = { apiKey: 'AKID-live-owner-value', secret: 'ASECRET-live-owner-value' };
const ready = {
  loading: false,
  failed: false,
  apiKey: '',
  secret: '',
  showApiKey: false,
  showSecret: false,
  onToggleApiKey: noop,
  onToggleSecret: noop,
};

describe('Giftedone saved-key status', () => {
  it('keeps both saved keys hidden until the owner asks to see them', () => {
    const output = text(render({ ...ready, ...keys }));
    expect(output).toContain('Saved API key');
    expect(output).toContain('Secret key');
    expect(output.match(/Show/g)).toHaveLength(2);
    expect(output).not.toContain(keys.apiKey);
    expect(output).not.toContain(keys.secret);
  });

  it('reveals only the key the owner opened', () => {
    const output = text(render({ ...ready, ...keys, showApiKey: true }));
    expect(output).toContain(keys.apiKey);
    expect(output).not.toContain(keys.secret);
    expect(output).toContain('Hide');
  });

  it('hides a key again when the owner closes it', () => {
    const output = text(render({ ...ready, ...keys, showApiKey: true, showSecret: true, showApiKey: false }));
    expect(output).not.toContain(keys.apiKey);
    expect(output).toContain(keys.secret);
  });

  it('offers no reveal control for a key that is not saved', () => {
    const output = text(render({ ...ready, apiKey: keys.apiKey }));
    expect(output.match(/Not saved/g)).toHaveLength(1);
    expect(output.match(/Show/g)).toHaveLength(1);
    expect(testids(render({ ...ready, apiKey: keys.apiKey }))).not.toContain('secret-value');
  });

  it('does not claim absence while the settings are loading', () => {
    const output = text(render({ ...ready, ...keys, loading: true }));
    expect(output).toContain('Checking saved credentials');
    expect(output).not.toContain('Not saved');
    expect(output).not.toContain(keys.apiKey);
  });

  it('never presents stale saved-key status after a failed read', () => {
    const node = render({ ...ready, ...keys, failed: true, showApiKey: true, showSecret: true });
    expect(node.props.role).toBe('alert');
    expect(text(node)).toContain('Could not check saved credentials');
    expect(text(node)).not.toContain('Not saved');
    expect(text(node)).not.toContain(keys.apiKey);
    expect(text(node)).not.toContain(keys.secret);
  });
});
