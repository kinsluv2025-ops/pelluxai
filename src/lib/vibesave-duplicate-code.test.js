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
});
