import { describe, expect, it } from 'vitest';
import { draftError } from './draft-validation';
const draft = { recipient: 'test@example.com', subject: 'LuxMail test', body: 'Test message' };
describe('LuxMail compose drafts', () => {
  it('requires all three fields, including trimmed subject and body', () => {
    expect(draftError({ ...draft, subject: ' ' }, draft.recipient)).not.toBe('');
    expect(draftError({ ...draft, body: ' ' }, draft.recipient)).not.toBe('');
    expect(draftError({ ...draft, recipient: '' }, draft.recipient)).not.toBe('');
  });
  it('limits subject to 150 characters', () => {
    expect(draftError({ ...draft, subject: 's'.repeat(150) }, draft.recipient)).toBe('');
    expect(draftError({ ...draft, subject: 's'.repeat(151) }, draft.recipient)).not.toBe('');
  });
  it('limits body to 5000 characters', () => {
    expect(draftError({ ...draft, body: 'b'.repeat(5000) }, draft.recipient)).toBe('');
    expect(draftError({ ...draft, body: 'b'.repeat(5001) }, draft.recipient)).not.toBe('');
  });
  it('allows only the signed-in email', () => {
    expect(draftError({ ...draft, recipient: ' TEST@EXAMPLE.COM ' }, draft.recipient)).toBe('');
    expect(draftError({ ...draft, recipient: 'other@example.com' }, draft.recipient)).not.toBe('');
  });
});