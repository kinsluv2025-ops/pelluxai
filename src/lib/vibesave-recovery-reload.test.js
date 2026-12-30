import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../project-templates/vibesave/app.tsx.txt', import.meta.url), 'utf8');

describe('VibeSave connection recovery', () => {
  it('never reloads the whole page when the connection comes back', () => {
    expect(source).not.toContain('window.location.reload');
  });

  it('keeps a sign-in refresh wired to the recovery path', () => {
    expect(source).toContain('const recoverInitRef = useRef<() => void>(() => {});');
    expect(source).toContain('recoverInitRef.current = initializeAuth;');
    expect(source).toContain('if (recovered && !userRef.current) { recoverInitRef.current(); }');
  });

  it('still keeps retrying with growing waits after a recovery', () => {
    expect(source).toContain('schedule(Math.min(30000, Math.round(3000 * Math.pow(1.6, failures - 1))));');
    expect(source).toContain('schedule(15000);');
  });
});
