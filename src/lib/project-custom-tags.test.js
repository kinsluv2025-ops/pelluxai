import { describe, expect, it } from 'vitest';
import { readCustomTags, updateCustomTags, validateRootTextFile } from './project-custom-tags';
const meta = '<meta name="20ada9fb628e09c035758bc1b33d7e27d322eb20" content="20ada9fb628e09c035758bc1b33d7e27d322eb20" />';
const html = `<html><head><title>VibeSave</title>${meta}</head><body><main>App</main></body></html>`;
describe('project custom tags', () => {
  it('keeps future Admin ad saves consent-gated while returning the editable snippet', () => {
    const opted = html.replace('<head>', '<head><meta name="vibesave-consent" content="1">');
    const code = '<script src="https://example.com/ads.js"></script>';
    const updated = updateCustomTags(opted, 'ads', code);
    expect(updated).toContain(`<template data-consent-purpose="advertising">${code}</template>`);
    expect(readCustomTags(updated, 'ads')).toBe(code);
  });
  it('adopts the existing HilltopAds verification without duplicating it', () => {
    expect(readCustomTags(html, 'verification')).toBe(meta);
    const updated = updateCustomTags(html, 'verification', meta);
    expect(updated.split(meta)).toHaveLength(2);
    expect(updated).toContain('<title>VibeSave</title>');
  });
  it('updates ads without changing verification or app content', () => {
    const first = updateCustomTags(html, 'ads', '<script src="https://example.com/ad.js"></script>');
    const second = updateCustomTags(first, 'ads', '<script src="https://example.com/new.js"></script>');
    expect(second).not.toContain('/ad.js');
    expect(second).toContain('<main>App</main>');
    expect(readCustomTags(second, 'verification')).toBe(meta);
    expect(readCustomTags(second, 'ads')).toContain('/new.js');
  });
  it('removes only the selected managed code', () => {
    const updated = updateCustomTags(updateCustomTags(html, 'ads', '<script>ad()</script>'), 'ads', '');
    expect(updated).toContain(meta);
    expect(updated).not.toContain('ad()');
  });
  it('refuses scripts in verification tags', () => expect(() => updateCustomTags(html, 'verification', '<script>alert(1)</script>')).toThrow());
  it('refuses a complete page as an ad snippet', () => expect(() => updateCustomTags(html, 'ads', '<body>ad</body>')).toThrow());
  it('accepts ads.txt and HilltopAds root verification files', () => {
    expect(() => validateRootTextFile('ads.txt', 'seller, 123, DIRECT')).not.toThrow();
    expect(() => validateRootTextFile('20ada9fb628e09c03575.txt', 'verification')).not.toThrow();
  });
  it('refuses nested and non-text upload paths', () => {
    expect(() => validateRootTextFile('../ads.txt', 'a')).toThrow();
    expect(() => validateRootTextFile('index.html', 'a')).toThrow();
  });
});
