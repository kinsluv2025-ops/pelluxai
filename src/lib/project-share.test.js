import { test, expect } from 'bun:test';
import { applyProjectShare, shareImageResponse } from './project-share';
const project = { id: '123', name: 'My app', description: 'Download public videos.', banner_url: 'data:image/webp;base64,YQ==', icon_url: null, published_slug: 'my-app', custom_domain: 'my.app', custom_domain_verified: true };
test('saved description replaces stale previews without changing visible page', () => {
  const html = applyProjectShare('<head><meta property="og:description" content="JWT"><meta name="description" content="old"></head><body>Existing app</body>', project);
  expect(html).not.toContain('JWT');
  expect(html).toContain('content="Download public videos."');
  expect(html).toContain('<body>Existing app</body>');
  expect(html.match(/property="og:description"/g)).toHaveLength(1);
  expect(html).toContain('https://my.app/');
  expect(html).not.toContain('data:image');
});
test('uses shared address until domain ownership is verified', () => {
  expect(applyProjectShare('<head></head>', { ...project, custom_domain_verified: false })).toContain('https://pelluxai.com/p/my-app');
});
test('escapes owner supplied text rather than injecting markup', () => {
  expect(applyProjectShare('<head></head>', { ...project, description: '\"><script>alert(1)</script>' })).not.toContain('<script>');
});
test('keeps original metadata when no settings are saved', () => {
  expect(applyProjectShare('<head>original</head>', { ...project, description: null, banner_url: null })).toBe('<head>original</head>');
});
test('serves image bytes to crawlers without a login', async () => {
  const response = shareImageResponse(project.banner_url);
  expect(response.headers.get('content-type')).toBe('image/webp');
  expect(await response.text()).toBe('a');
  expect(shareImageResponse(null).status).toBe(404);
});
test('never redirects share images to outside sites', () => {
  expect(shareImageResponse('https://evil.example/x.png').status).toBe(404);
  expect(shareImageResponse('https://pelluxai.com.evil.example/x.png').status).toBe(404);
  expect(shareImageResponse('https://pelluxai.com/x.png').status).toBe(302);
});
