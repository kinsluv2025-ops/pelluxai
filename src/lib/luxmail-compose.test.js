import { describe, test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { transform } from 'sucrase';

const source = readFileSync(new URL('../project-templates/luxmail/compose-addresses.ts.txt', import.meta.url), 'utf8');
const code = transform(source, { transforms: ['typescript', 'imports'] }).code;
const exports = {};
new Function('exports', code)(exports);
const { senderLocal, recipientAddresses } = exports;

describe('LuxMail compose address selection', () => {
  test('selected mailbox keeps its exact local part in the existing send request', () => {
    expect(senderLocal('marketing@pelluxai.com')).toBe('marketing');
    expect(senderLocal(' SUPPORT@PELLUXAI.COM ')).toBe('support');
  });
  test('other domains are never silently rewritten to a different sender', () => {
    expect(senderLocal('marketing@custom.example')).toBeNull();
    expect(senderLocal('bad name@pelluxai.com')).toBeNull();
  });
  test('recipient picker includes all supplied user and mailbox emails once', () => {
    expect(recipientAddresses(['Owner@example.com', 'marketing@pelluxai.com', ' owner@example.com ', '', 'not-an-email', 'customer@example.com']))
      .toEqual(['customer@example.com', 'marketing@pelluxai.com', 'owner@example.com']);
  });
});