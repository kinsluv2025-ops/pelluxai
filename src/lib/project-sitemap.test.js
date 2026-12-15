import { describe, expect, it } from 'vitest';
import { projectRobotsTxt, projectSitemapXml } from './project-sitemap';

const own = '<?xml version="1.0"?><urlset><url><loc>https://vibesave.xyz/</loc></url><url><loc>https://www.vibesave.xyz/about</loc></url></urlset>';

describe('a published project’s own sitemap and robots.txt', () => {
  it('serves the saved sitemap when every page is on the project’s address', () => {
    expect(projectSitemapXml('vibesave.xyz', own)).toBe(own);
  });
  it('never lists another website’s pages', () => {
    for (const saved of [null, '', '<h1>VibeSave</h1>', '<urlset><url><loc>https://pelluxai.com</loc></url></urlset>', own.replace('www.vibesave.xyz/about', 'pelluxai.com/docs'), own.replace('https://vibesave.xyz/', 'http://vibesave.xyz/')]) {
      const xml = projectSitemapXml('vibesave.xyz', saved);
      expect([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])).toEqual(['https://vibesave.xyz/']);
      expect(xml).not.toContain('lastmod');
    }
  });
  it('points a foreign Sitemap line in robots.txt at the project’s own sitemap and keeps the other rules', () => {
    expect(projectRobotsTxt('vibesave.xyz', 'User-agent: *\nAllow: /\nDisallow: /admin\n\nSitemap: https://pelluxai.com/sitemap.xml\n'))
      .toBe('User-agent: *\nAllow: /\nDisallow: /admin\n\nSitemap: https://vibesave.xyz/sitemap.xml\n');
    const kept = 'User-agent: *\nDisallow: /\nSitemap: https://www.vibesave.xyz/sitemap.xml\n';
    expect(projectRobotsTxt('vibesave.xyz', kept)).toBe(kept);
  });
  it('writes a default robots.txt when none is saved', () => {
    expect(projectRobotsTxt('luxmail.pro', null)).toBe('User-agent: *\nAllow: /\n\nSitemap: https://luxmail.pro/sitemap.xml\n');
  });
});
