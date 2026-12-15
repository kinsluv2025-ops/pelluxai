import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { checkAdsenseReadiness, countWords, GOOGLE_ADS_WORDING, normalizeLiveSite, popUnderNetworks, robotsBlocksGoogle, summarizeReadiness } from './vibesave-adsense-readiness';
import { vibeSaveAdsenseReadiness } from './vibesave-adsense-readiness.server';
import { VIBESAVE_PAGES } from './vibesave-pages';
import { serializeAdNetworks } from './vibesave-ads';
import { updateCustomTags } from './project-custom-tags';

const project = '4cbbd551-5c10-459f-816c-90bfaa1ef40a';
const line = 'google.com, pub-1621523382635063, DIRECT, f08c47fec0942fa0';
const words = (count, word = 'word') => Array.from({ length: count }, () => word).join(' ');
const adsense = {
  id: 'adsense', name: 'Google AdSense', publisherId: 'pub-1621523382635063',
  verificationTag: '<meta name="google-adsense-account" content="ca-pub-1621523382635063" />',
  snippet: '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1621523382635063" crossorigin="anonymous"></script>',
  placements: ['home', 'results', 'download'], display: 'background',
};
const popunder = { id: 'adsterra-popunder', name: 'Adsterra Popunder', publisherId: '1', verificationTag: '', snippet: '<script src="https://accountut.com/1/abc"></script>', placements: ['home'], display: 'background' };
const footer = '<nav><a href="/privacy-policy">Privacy Policy</a><a href="/about">About</a><a href="/contact">Contact Us</a></nav>';
const app = "location.pathname.endsWith('/privacy-policy') <h2>How it works</h2>";

function ready(overrides = {}) {
  return {
    pages: {
      privacy: { title: 'Privacy Policy', body: `${words(160)} We use cookies. ${GOOGLE_ADS_WORDING} Contact support@vibesave.xyz.` },
      about: { title: 'About', body: words(70, 'about') },
      contact: { title: 'Contact Us', body: 'Write to support@vibesave.xyz any time.' },
    },
    footerSource: footer, appSource: app, networks: [adsense], verification: adsense.verificationTag, adsTxt: line + '\n',
    live: {
      host: 'vibesave.xyz',
      adsTxt: { status: 200, body: line + '\n' },
      robots: { status: 200, body: 'User-agent: *\nAllow: /\n\nSitemap: https://vibesave.xyz/sitemap.xml\n' },
      sitemap: { status: 200, body: '<urlset><url><loc>https://vibesave.xyz/</loc></url><url><loc>https://www.vibesave.xyz/privacy-policy</loc></url></urlset>' },
    },
    ...overrides,
  };
}
const statusOf = (input, id) => checkAdsenseReadiness(input).find((item) => item.id === id)?.status;
const itemOf = (input, id) => checkAdsenseReadiness(input).find((item) => item.id === id);

describe('VibeSave AdSense approval checklist', () => {
  it('marks a complete site ready except for the part only Google can review', () => {
    const items = checkAdsenseReadiness(ready());
    expect(items.filter((item) => item.status === 'attention')).toEqual([]);
    expect(items.filter((item) => item.status === 'manual').map((item) => item.id)).toEqual(['google-content-review']);
    expect(summarizeReadiness(items)).toEqual({ ready: items.length - 1, attention: 0, manual: 1, total: items.length });
    expect(items.filter((item) => item.status === 'pass').every((item) => !('fix' in item))).toBe(true);
    expect(new Set(items.map((item) => item.group))).toEqual(new Set(['policy', 'content', 'navigation', 'adstxt']));
  });

  describe('policy pages', () => {
    it('needs a full Privacy Policy', () => {
      const input = ready();
      input.pages.privacy.body = 'Short policy about cookies and ads.';
      expect(statusOf(input, 'privacy-length')).toBe('attention');
      expect(countWords('one two-three four’s')).toBe(3);
    });
    it('needs cookies and advertising mentioned', () => {
      const input = ready();
      input.pages.privacy.body = words(200);
      const item = itemOf(input, 'privacy-cookies-ads');
      expect(item.status).toBe('attention');
      expect(item.detail).toContain('cookies or advertising');
    });
    it("needs Google's advertising cookies and an opt-out, and offers Google's wording", () => {
      const input = ready();
      input.pages.privacy.body = `${words(200)} Analytics cookies (e.g., Google Analytics). We may use advertising networks.`;
      const item = itemOf(input, 'privacy-google-ads');
      expect(item.status).toBe('attention');
      expect(item.fix).toContain(GOOGLE_ADS_WORDING);
      input.pages.privacy.body += ' Google uses cookies to serve ads on this site.';
      expect(itemOf(input, 'privacy-google-ads').detail).toContain('opt out');
      input.pages.privacy.body += ' You can opt out at https://adssettings.google.com.';
      expect(statusOf(input, 'privacy-google-ads')).toBe('pass');
    });
    it('needs a contact address, an About text and a way to reach the owner', () => {
      const input = ready();
      input.pages.privacy.body = words(200);
      input.pages.about.body = 'Tiny.';
      input.pages.contact.body = 'Say hello.';
      expect(statusOf(input, 'privacy-contact')).toBe('attention');
      expect(statusOf(input, 'about-length')).toBe('attention');
      expect(statusOf(input, 'contact-method')).toBe('attention');
    });
    it('flags pages that open only as pop-up boxes', () => {
      const input = ready({ footerSource: "<nav><a href=\"/privacy-policy\">Privacy Policy</a><button onClick={() => setOpen('about')}>About</button><button>Contact Us</button></nav>" });
      expect(statusOf(input, 'privacy-own-page')).toBe('pass');
      expect(statusOf(input, 'about-contact-own-pages')).toBe('attention');
      expect(statusOf(input, 'footer-links')).toBe('pass');
      expect(statusOf(ready({ footerSource: '<nav></nav>' }), 'privacy-own-page')).toBe('attention');
    });
  });

  describe('original content', () => {
    it('flags starter text that was never rewritten', () => {
      const input = ready();
      input.pages.about = structuredClone(VIBESAVE_PAGES.about);
      const item = itemOf(input, 'pages-own-words');
      expect(item.status).toBe('attention');
      expect(item.detail).toContain('About');
      expect(item.detail).not.toContain('Contact Us');
    });
    it('flags a home page with only the tool', () => {
      expect(statusOf(ready({ appSource: "'/privacy-policy' <h1>Download videos</h1>" }), 'home-guide')).toBe('attention');
    });
    it('flags switched-on pop-under cards without touching banners, in-page ads or switched-off cards', () => {
      const banner = { ...popunder, id: 'b', name: 'Referral banner', display: 'banner', snippet: '<a href="https://x.example"><img src="https://x.example/a.gif"></a>' };
      const inpage = { ...popunder, id: 'i', name: 'Social Bar', display: 'inpage' };
      const off = { ...popunder, id: 'o', name: 'Old Popunder', placements: [] };
      expect(popUnderNetworks([adsense, popunder, banner, inpage, off]).map((network) => network.id)).toEqual(['adsterra-popunder']);
      const item = itemOf(ready({ networks: [adsense, popunder] }), 'no-pop-unders');
      expect(item.status).toBe('attention');
      expect(item.detail).toContain('Adsterra Popunder');
      expect(item.fix).toContain('Nothing is changed for you');
    });
    it("never claims Google's content review passed", () => {
      expect(statusOf(ready(), 'google-content-review')).toBe('manual');
    });
  });

  describe('navigation', () => {
    it('names the links missing from the bottom of the page', () => {
      const item = itemOf(ready({ footerSource: '<nav><a href="/privacy-policy">Privacy Policy</a></nav>' }), 'footer-links');
      expect(item.status).toBe('attention');
      expect(item.detail).toContain('About, Contact Us');
    });
    it('flags a robots.txt that shuts Google out, and only then', () => {
      expect(robotsBlocksGoogle('User-agent: *\nDisallow: /')).toBe(true);
      expect(robotsBlocksGoogle('User-agent: Mediapartners-Google\nDisallow: /')).toBe(true);
      expect(robotsBlocksGoogle('User-agent: bingbot\nDisallow: /\n\nUser-agent: *\nAllow: /')).toBe(false);
      expect(robotsBlocksGoogle('User-agent: *\nDisallow: /admin')).toBe(false);
      const input = ready();
      input.live.robots = { status: 200, body: 'User-agent: *\nDisallow: /' };
      expect(statusOf(input, 'robots-allows-google')).toBe('attention');
      input.live.robots = { status: 404, body: 'Not found' };
      expect(statusOf(input, 'robots-allows-google')).toBe('pass');
    });
    it("flags a sitemap that lists another website's pages", () => {
      const input = ready();
      input.live.sitemap = { status: 200, body: '<urlset><url><loc>https://pelluxai.com/</loc></url></urlset>' };
      const item = itemOf(input, 'sitemap-own-pages');
      expect(item.status).toBe('attention');
      expect(item.detail).toContain('pelluxai.com');
      input.live.sitemap = { status: 200, body: '<!doctype html><html></html>' };
      expect(itemOf(input, 'sitemap-own-pages').detail).toContain('no sitemap was found');
    });
    it('flags a robots.txt that points to another website’s sitemap', () => {
      const input = ready();
      input.live.robots = { status: 200, body: 'User-agent: *\nAllow: /\nSitemap: https://pelluxai.com/sitemap.xml' };
      expect(statusOf(input, 'sitemap-own-pages')).toBe('attention');
    });
  });

  describe('AdSense code and ads.txt', () => {
    it('needs the AdSense card, ownership tag and ads.txt line for the same publisher', () => {
      expect(statusOf(ready({ networks: [] }), 'adsense-code')).toBe('attention');
      expect(statusOf(ready({ networks: [{ ...adsense, placements: ['results'] }] }), 'adsense-code')).toBe('attention');
      expect(statusOf(ready({ verification: '' }), 'adsense-meta')).toBe('attention');
      expect(statusOf(ready({ verification: '<meta name="google-adsense-account" content="ca-pub-9999999999999999" />' }), 'adsense-meta')).toBe('attention');
      const missing = itemOf(ready({ adsTxt: 'google.com, pub-9999999999999999, DIRECT, f08c47fec0942fa0' }), 'ads-txt-saved');
      expect(missing.status).toBe('attention');
      expect(missing.detail).toContain(line);
      expect(statusOf(ready({ adsTxt: `# ads\nGOOGLE.COM,   pub-1621523382635063,  direct, f08c47fec0942fa0  # main` }), 'ads-txt-saved')).toBe('pass');
    });
    it('checks the live ads.txt separately from the saved one', () => {
      const input = ready();
      input.live.adsTxt = { status: 404, body: 'Not found' };
      expect(itemOf(input, 'ads-txt-live').detail).toContain('answered 404');
      input.live.adsTxt = { status: 200, body: '<!DOCTYPE html><html></html>' };
      expect(statusOf(input, 'ads-txt-live')).toBe('attention');
      input.live.adsTxt = { status: 200, body: 'other.com, 1, DIRECT' };
      expect(itemOf(input, 'ads-txt-live').detail).toContain('does not contain');
      expect(statusOf(input, 'ads-txt-saved')).toBe('pass');
    });
  });

  it('says so instead of guessing when the live address cannot be read', () => {
    const input = ready({ live: normalizeLiveSite(undefined) });
    const manual = checkAdsenseReadiness(input).filter((item) => item.status === 'manual').map((item) => item.id);
    expect(manual).toEqual(['google-content-review', 'robots-allows-google', 'sitemap-own-pages', 'ads-txt-live']);
  });

  it('bounds what the Admin browser reports about the live address', () => {
    const live = normalizeLiveSite({ host: 'VibeSave.xyz', adsTxt: { status: 200, body: 'x'.repeat(50_000) }, robots: { status: 'nope' }, sitemap: 'text' });
    expect(live.host).toBe('vibesave.xyz');
    expect(live.adsTxt.body).toHaveLength(20_000);
    expect(live.robots).toBeNull();
    expect(live.sitemap).toBeNull();
    expect(normalizeLiveSite({ host: 'evil.example/<script>' }).host).toBe('');
  });
});

describe('VibeSave AdSense checklist request', () => {
  const db = (rows, error = null) => ({ from: () => { const q = { select: () => q, eq: () => q, in: async () => ({ data: rows, error }) }; return q; } });
  const pagesFile = (pages) => '// Saved from VibeSave Admin. Plain text only.\nexport default ' + JSON.stringify(pages, null, 2) + ';\n';

  it('refuses anyone but the VibeSave owner before reading anything', async () => {
    const closed = { from: () => { throw new Error('must not read'); } };
    expect((await vibeSaveAdsenseReadiness(closed, project, false, {})).status).toBe(403);
    expect((await vibeSaveAdsenseReadiness(closed, 'another-project', true, {})).status).toBe(403);
  });
  it('reports a load failure instead of an empty checklist', async () => {
    expect((await vibeSaveAdsenseReadiness(db(null, { message: 'down' }), project, true, {})).status).toBe(503);
    expect((await vibeSaveAdsenseReadiness(db([{ path: 'src/lib/sitePages.ts', content: 'broken' }]), project, true, {})).status).toBe(503);
  });
  it('builds the checklist from the saved site and the reported live files', async () => {
    const complete = ready();
    const rows = [
      { path: 'index.html', content: updateCustomTags('<html><head></head><body></body></html>', 'verification', adsense.verificationTag) },
      { path: 'ads.txt', content: line + '\n' },
      { path: 'src/App.tsx', content: app },
      { path: 'src/components/SiteFooter.tsx', content: footer },
      { path: 'src/lib/adNetworks.ts', content: serializeAdNetworks([adsense, popunder]) },
      { path: 'src/lib/sitePages.ts', content: pagesFile(complete.pages) },
    ];
    const result = await vibeSaveAdsenseReadiness(db(rows), project, true, { live: complete.live });
    expect(result.items.filter((item) => item.status === 'attention').map((item) => item.id)).toEqual(['no-pop-unders']);
    expect(result.summary.attention).toBe(1);
    expect(Number.isNaN(Date.parse(result.checkedAt))).toBe(false);
  });
});

describe('the VibeSave site templates', () => {
  const template = (name) => readFileSync(`src/project-templates/vibesave/${name}`, 'utf8');
  it('give Privacy Policy, About and Contact Us their own addresses and the home page a written guide', () => {
    const appSource = template('app.tsx.txt') + '\n' + template('home-guide.tsx.txt');
    const input = ready({ footerSource: template('site-footer.tsx.txt'), appSource });
    for (const id of ['privacy-own-page', 'about-contact-own-pages', 'footer-links', 'home-guide']) expect(statusOf(input, id)).toBe('pass');
    for (const path of ["'/about'", "'/privacy-policy'", 'contact(-us)?']) expect(template('app.tsx.txt')).toContain(path);
    expect(template('app.tsx.txt')).toContain('<HomeGuide />');
  });
});
