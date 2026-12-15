import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { createRequire } from 'node:module';
import { adSaveBlocker, checkAdConfiguration, checkDuplicateAdCodes } from './vibesave-ads';

const source = readFileSync(new URL('../project-templates/vibesave/hilltopads-panel.tsx.txt', import.meta.url), 'utf8');
const helpers = source.slice(source.indexOf('type Placement ='), source.indexOf('/** Format samples are inert'));
const code = ts.transpileModule(helpers, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const exports = {};
new Function('exports', 'require', code)(exports, createRequire(import.meta.url));
const checkTemplateDuplicates = exports.checkDuplicateAdCodes;

function card(id, snippet = '', verificationTag = '') {
  return { id, name: id, publisherId: '', verificationTag, snippet, placements: ['home'] };
}

describe('VibeSave duplicate ad and verification code warnings', () => {
  it('warns both cards when the same ad code is pasted with different whitespace', () => {
    const first = card('First ad', '<script src="https://cdn.example/ad.js"></script>');
    const second = card('Second ad', '  <script   src="https://cdn.example/ad.js"></script>\n');
    for (const check of [checkDuplicateAdCodes, checkTemplateDuplicates]) {
      const checks = check([first, second]);
      expect(checks).toHaveLength(2);
      expect(checks).toEqual(expect.arrayContaining([
        expect.objectContaining({ level: 'warning', code: 'duplicate-ad-code', networkId: 'First ad', message: expect.stringContaining('Second ad') }),
        expect.objectContaining({ level: 'warning', code: 'duplicate-ad-code', networkId: 'Second ad', message: expect.stringContaining('First ad') }),
      ]));
    }
  });

  it('detects the same provider script address inside different loader code', () => {
    const first = card('First ad', '<script>const s=document.createElement("script");s.src="//cdn.example/ad.js";</script>');
    const second = card('Second ad', '<script async src="https://cdn.example/ad.js"></script>');
    expect(checkDuplicateAdCodes([first, second])).toHaveLength(2);
    expect(checkTemplateDuplicates([first, second])).toHaveLength(2);
  });

  it('detects a repeated verification meta tag even when its attributes are reordered', () => {
    const first = card('First ad', '<script src="https://cdn.example/first.js"></script>', '<meta name="site-check" content="token-123" />');
    const second = card('Second ad', '<script src="https://cdn.example/second.js"></script>', '<meta content="token-123" name="site-check">');
    for (const check of [checkDuplicateAdCodes, checkTemplateDuplicates]) {
      const checks = check([first, second]);
      expect(checks).toHaveLength(2);
      expect(checks.every((item) => item.code === 'duplicate-verification-code')).toBe(true);
    }
  });

  it('ignores empty fields and genuinely different cards', () => {
    const first = card('First ad', '<script src="https://cdn.example/first.js"></script>', '<meta name="first" content="one">');
    const second = card('Second ad', '<script src="https://cdn.example/second.js"></script>', '<meta name="second" content="two">');
    expect(checkDuplicateAdCodes([first, second, card('Empty'), card('Also empty')])).toEqual([]);
    expect(checkTemplateDuplicates([first, second, card('Empty'), card('Also empty')])).toEqual([]);
  });

  it('includes duplicates in configuration checks without blocking an intentional save', () => {
    const first = card('First ad', '<script src="https://cdn.example/ad.js"></script>');
    const second = card('Second ad', '<script src="https://cdn.example/ad.js"></script>');
    const checks = checkAdConfiguration({ networks: [first, second], verification: '', adsTxt: '' });
    const duplicates = checks.filter((item) => item.code === 'duplicate-ad-code');
    expect(duplicates).toHaveLength(2);
    expect(adSaveBlocker(duplicates)).toBeUndefined();
    expect(checks.some((item) => item.code === 'configuration-valid')).toBe(false);
  });

  // Regression: the Admin cards recompute warnings from the current draft, so fixing one card must clear both.
  describe('warnings clear once the repeated code is edited or removed', () => {
    const adCode = '<script src="https://cdn.example/ad.js"></script>';
    const tag = '<meta name="site-check" content="token-123" />';
    const codes = (checks) => checks.map((item) => `${item.code}:${item.networkId}`).sort();

    for (const [label, check] of [['saved-settings checker', checkDuplicateAdCodes], ['Admin card checker', checkTemplateDuplicates]]) {
      it(`${label}: editing a repeated ad snippet clears the warning on both cards`, () => {
        const draft = [card('first', adCode), card('second', adCode), card('third', '<script src="https://cdn.example/other.js"></script>')];
        expect(codes(check(draft))).toEqual(['duplicate-ad-code:first', 'duplicate-ad-code:second']);
        const edited = draft.map((item) => item.id === 'second' ? { ...item, snippet: '<script src="https://cdn.example/new-zone.js"></script>' } : item);
        expect(check(edited)).toEqual([]);
      });

      it(`${label}: emptying a repeated ad snippet or deleting its card clears the warning`, () => {
        const draft = [card('first', adCode), card('second', adCode)];
        expect(check(draft)).toHaveLength(2);
        expect(check(draft.map((item) => item.id === 'second' ? { ...item, snippet: '' } : item))).toEqual([]);
        expect(check(draft.filter((item) => item.id !== 'second'))).toEqual([]);
      });

      it(`${label}: editing or removing a repeated verification tag clears only that warning`, () => {
        const draft = [card('first', adCode, tag), card('second', adCode, tag)];
        expect(codes(check(draft))).toEqual(['duplicate-ad-code:first', 'duplicate-ad-code:second', 'duplicate-verification-code:first', 'duplicate-verification-code:second']);
        const tagRemoved = draft.map((item) => item.id === 'second' ? { ...item, verificationTag: '' } : item);
        expect(codes(check(tagRemoved))).toEqual(['duplicate-ad-code:first', 'duplicate-ad-code:second']);
        const tagEdited = draft.map((item) => item.id === 'second' ? { ...item, verificationTag: '<meta name="site-check" content="token-456" />' } : item);
        expect(codes(check(tagEdited))).toEqual(['duplicate-ad-code:first', 'duplicate-ad-code:second']);
      });

      it(`${label}: with three copies, the warning stays on the two cards that still repeat`, () => {
        const draft = [card('first', adCode), card('second', adCode), card('third', adCode)];
        expect(new Set(check(draft).map((item) => item.networkId))).toEqual(new Set(['first', 'second', 'third']));
        const remaining = check(draft.map((item) => item.id === 'third' ? { ...item, snippet: '' } : item));
        expect(codes(remaining)).toEqual(['duplicate-ad-code:first', 'duplicate-ad-code:second']);
      });
    }

    it('the full configuration check reports no duplicate once the repeat is fixed', () => {
      const draft = [card('first', adCode, tag), card('second', adCode)];
      const before = checkAdConfiguration({ networks: draft, verification: tag, adsTxt: '' });
      expect(before.some((item) => item.code === 'duplicate-ad-code')).toBe(true);
      const fixed = [draft[0], { ...draft[1], snippet: '<script src="https://cdn.example/second.js"></script>' }];
      const after = checkAdConfiguration({ networks: fixed, verification: tag, adsTxt: '' });
      expect(after.some((item) => item.code.startsWith('duplicate-'))).toBe(false);
    });

    it('the Admin cards and summary read their warnings from the current draft, not from a stored result', () => {
      expect(source).toContain('const duplicateChecks = checkDuplicateAdCodes(networks);');
      expect(source).not.toMatch(/setDuplicateChecks|useState[^\n]*duplicateChecks/);
    });
  });
});
