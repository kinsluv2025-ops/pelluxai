import { describe, expect, it } from 'vitest';
import { githubCallbackOrigin } from './github-origin';

describe('GitHub callback origin authorization', () => {
  it('rejects unrelated shared-hosting apps instead of sending them authorization codes', () => {
    expect(() => githubCallbackOrigin('https://attacker.lovable.app')).toThrow();
    expect(() => githubCallbackOrigin('https://pelluxai.lovable.app.attacker.example')).toThrow();
  });
  it('keeps the exact published Pellux addresses working', () => {
    for (const origin of ['https://pelluxai.com', 'https://www.pelluxai.com', 'https://pelluxai.lovable.app']) {
      expect(githubCallbackOrigin(origin)).toBe(origin);
    }
  });
  it('allows only this project preview rather than every preview hostname', () => {
    expect(githubCallbackOrigin('https://id-preview--ab70373c-a874-4b08-b453-633e9087857c.lovable.app')).toBe('https://id-preview--ab70373c-a874-4b08-b453-633e9087857c.lovable.app');
    expect(() => githubCallbackOrigin('https://id-preview--another-project.lovable.app')).toThrow();
  });
  it('rejects credentials, altered ports, paths and insecure published origins', () => {
    for (const input of ['https://attacker@pelluxai.com', 'https://pelluxai.com:444', 'https://pelluxai.com/other', 'https://pelluxai.com?next=evil', 'https://pelluxai.com#evil', 'http://pelluxai.com']) {
      expect(() => githubCallbackOrigin(input)).toThrow();
    }
  });
  it('permits the exact local dev origins only when the server enables development', () => {
    expect(() => githubCallbackOrigin('http://localhost:8080')).toThrow();
    expect(githubCallbackOrigin('http://localhost:8080', true)).toBe('http://localhost:8080');
    expect(githubCallbackOrigin('http://127.0.0.1:8080', true)).toBe('http://127.0.0.1:8080');
    expect(() => githubCallbackOrigin('http://localhost:9999', true)).toThrow();
  });
});