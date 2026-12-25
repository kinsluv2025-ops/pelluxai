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
const ready = { loading: false, failed: false, apiKeySaved: false, secretSaved: false };
describe('Giftedone saved-key status', () => {
  it('confirms both saved keys without exposing any key material', () => {
    const output = text(render({ ...ready, apiKeySaved: true, secretSaved: true }));
    expect(output.match(/Saved \(hidden\)/g)).toHaveLength(2);
    expect(output).not.toContain('Not saved');
  });
  it('shows absence when neither key is saved', () => {
    expect(text(render(ready)).match(/Not saved/g)).toHaveLength(2);
  });
  it('does not infer a saved secret from a saved API key', () => {
    const output = text(render({ ...ready, apiKeySaved: true }));
    expect(output.match(/Saved \(hidden\)/g)).toHaveLength(1);
    expect(output).toContain('Secret key Not saved');
  });
  it('does not claim absence while the settings are loading', () => {
    const output = text(render({ ...ready, loading: true }));
    expect(output).toContain('Checking saved credentials');
    expect(output).not.toContain('Not saved');
  });
  it('never presents stale saved-key status after a failed read', () => {
    const node = render({ ...ready, failed: true, apiKeySaved: true, secretSaved: true });
    expect(node.props.role).toBe('alert');
    expect(text(node)).toContain('Could not check saved credentials');
    expect(text(node)).not.toContain('Saved (hidden)');
    expect(text(node)).not.toContain('Not saved');
  });
});