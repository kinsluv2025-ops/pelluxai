import { detectAdFormat, type AdNetwork } from "./vibesave-ads";
import { VIBESAVE_PAGES } from "./vibesave-pages";

/** pass = verified, attention = something to fix, manual = cannot be verified automatically. */
export type ReadinessStatus = "pass" | "attention" | "manual";
export type ReadinessGroup = "policy" | "content" | "navigation" | "adstxt";
export type ReadinessItem = { id: string; group: ReadinessGroup; status: ReadinessStatus; title: string; detail: string; fix?: string };
export type LiveFile = { status: number; body: string } | null;
export type LiveSite = { host: string; adsTxt: LiveFile; robots: LiveFile; sitemap: LiveFile };
export type SitePage = { title: string; body: string };
export type ReadinessInput = {
  pages: { privacy: SitePage; about: SitePage; contact: SitePage };
  footerSource: string;
  appSource: string;
  networks: AdNetwork[];
  verification: string;
  adsTxt: string;
  live: LiveSite;
};

export const PRIVACY_MIN_WORDS = 150;
export const ABOUT_MIN_WORDS = 60;
const PAGES_EDITOR = "Admin → Privacy, About & Contact";
const LIVE_UNAVAILABLE = "This could not be read from the address you are using. Open Admin on your live website address and check again.";

/** Google's required AdSense privacy wording, offered as text the owner can paste. */
export const GOOGLE_ADS_WORDING =
  "Third-party vendors, including Google, use cookies to serve ads based on your prior visits to this website or other websites. " +
  "Google's use of advertising cookies enables it and its partners to serve ads based on your visits to this site and/or other sites on the Internet. " +
  "You may opt out of personalised advertising by visiting Ads Settings (https://adssettings.google.com) or www.aboutads.info.";

export function countWords(text: string): number {
  return (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length;
}

function liveFile(value: unknown): LiveFile {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const status = Number(record["status"]);
  if (!Number.isInteger(status) || status < 100 || status > 599) return null;
  return { status, body: String(record["body"] ?? "").slice(0, 20_000) };
}

/** Bounds what the Admin browser reports about the live address; it is shown back to that owner only. */
export function normalizeLiveSite(value: unknown): LiveSite {
  const record = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const host = String(record["host"] ?? "").trim().toLowerCase();
  return {
    host: /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host) && host.length <= 253 ? host : "",
    adsTxt: liveFile(record["adsTxt"]),
    robots: liveFile(record["robots"]),
    sitemap: liveFile(record["sitemap"]),
  };
}

const isHtml = (body: string) => /^\s*<(?:!doctype|html)\b/i.test(body);
const sameSite = (host: string, site: string) => host === site || host === `www.${site}` || `www.${host}` === site;
const hostOf = (url: string) => { try { return new URL(url.trim()).hostname.toLowerCase(); } catch { return ""; } };
const adsenseNetwork = (networks: AdNetwork[]) => networks.find((network) => network.id === "adsense" || /adsense/i.test(network.name));

/** True when robots.txt tells every crawler, Googlebot or Google's ad crawler to stay out of the whole site. */
export function robotsBlocksGoogle(body: string): boolean {
  let agents: string[] = [];
  let inRules = false;
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const match = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!match) continue;
    const field = (match[1] ?? "").toLowerCase();
    const value = (match[2] ?? "").trim();
    if (field === "user-agent") {
      if (inRules) { agents = []; inRules = false; }
      agents.push(value.toLowerCase());
    } else if (field === "disallow" || field === "allow") {
      inRules = true;
      if (field === "disallow" && value === "/" && agents.some((agent) => agent === "*" || agent === "googlebot" || agent === "mediapartners-google")) return true;
    }
  }
  return false;
}

/** Ad cards that open pop-unders: Google's rules do not allow its ads beside them. */
export function popUnderNetworks(networks: AdNetwork[]): AdNetwork[] {
  const adsense = adsenseNetwork(networks);
  return networks.filter((network) => {
    if (network === adsense || !network.placements.length || !network.snippet.trim()) return false;
    const format = detectAdFormat(network.snippet);
    if (format === "banner" || format === "inpage") return false;
    return format === "popunder" || /pop[-\s]?under|popunder/i.test(network.name) || (network.display ?? "background") === "background";
  });
}

export function checkAdsenseReadiness(input: ReadinessInput): ReadinessItem[] {
  const items: ReadinessItem[] = [];
  const add = (group: ReadinessGroup, id: string, ok: boolean | "manual", title: string, detail: string, fix?: string) => {
    const status: ReadinessStatus = ok === "manual" ? "manual" : ok ? "pass" : "attention";
    items.push({ id, group, status, title, detail, ...(fix && status !== "pass" ? { fix } : {}) });
  };
  const { privacy, about, contact } = input.pages;
  const site = input.live.host;

  // Policy pages
  const privacyWords = countWords(privacy.body);
  add("policy", "privacy-length", privacyWords >= PRIVACY_MIN_WORDS, "Privacy Policy is a full page of text",
    privacyWords >= PRIVACY_MIN_WORDS ? `Your Privacy Policy has ${privacyWords} words.` : `Your Privacy Policy has only ${privacyWords} words. Google expects a complete policy, at least about ${PRIVACY_MIN_WORDS} words.`,
    `Add more detail in ${PAGES_EDITOR}.`);
  const mentionsCookies = /cookie/i.test(privacy.body);
  const mentionsAds = /advertis|\bads?\b/i.test(privacy.body);
  add("policy", "privacy-cookies-ads", mentionsCookies && mentionsAds, "Privacy Policy mentions cookies and advertising",
    mentionsCookies && mentionsAds ? "Your Privacy Policy tells visitors about cookies and advertising." : `Your Privacy Policy does not mention ${[mentionsCookies ? "" : "cookies", mentionsAds ? "" : "advertising"].filter(Boolean).join(" or ")}.`,
    `Explain that the site uses cookies and shows ads, in ${PAGES_EDITOR}.`);
  const namesGoogleAds = /adsense|doubleclick|google[^\n.]{0,160}\b(?:advertis\w*|ads?)\b|\b(?:advertis\w*|ads?)\b[^\n.]{0,160}google/i.test(privacy.body);
  const hasOptOut = /adssettings\.google|google\.com\/settings\/ads|ads settings|aboutads\.info|youronlinechoices|opt(?:ing)?[\s-]?out/i.test(privacy.body);
  add("policy", "privacy-google-ads", namesGoogleAds && hasOptOut, "Privacy Policy explains Google's advertising cookies and how to opt out",
    namesGoogleAds && hasOptOut ? "Your Privacy Policy names Google as an advertising partner and tells visitors how to opt out."
      : !namesGoogleAds ? "Your Privacy Policy does not say that Google and its partners use cookies to show ads. Google requires this on every site that shows its ads."
      : "Your Privacy Policy names Google's ads but does not tell visitors how to opt out of personalised advertising.",
    `Add this to your Privacy Policy in ${PAGES_EDITOR}: “${GOOGLE_ADS_WORDING}”`);
  const email = /[\w.+-]+@[\w-]+\.[\w.-]+/;
  add("policy", "privacy-contact", email.test(privacy.body), "Privacy Policy tells visitors how to contact you",
    email.test(privacy.body) ? "Your Privacy Policy includes a contact email address." : "Your Privacy Policy has no contact email address.",
    `Add your support email to the Privacy Policy in ${PAGES_EDITOR}.`);
  const privacyLinked = /href=["']\/privacy-policy["']/.test(input.footerSource) && input.appSource.includes("/privacy-policy");
  add("policy", "privacy-own-page", privacyLinked, "Privacy Policy opens as its own page",
    privacyLinked ? "The Privacy Policy has its own web address (/privacy-policy), so Google's reviewers can open it." : "The Privacy Policy does not open at its own web address, so Google's reviewers may not find it.",
    "Ask for the Privacy Policy to be given its own page address.");
  const aboutWords = countWords(about.body);
  add("policy", "about-length", aboutWords >= ABOUT_MIN_WORDS, "About page describes your site",
    aboutWords >= ABOUT_MIN_WORDS ? `Your About text has ${aboutWords} words.` : `Your About text has only ${aboutWords} words. Aim for at least ${ABOUT_MIN_WORDS} words about what the site does and who runs it.`,
    `Write more in ${PAGES_EDITOR}.`);
  const contactable = email.test(contact.body) || /https?:\/\/\S+|\+?\d[\d\s().-]{7,}\d/.test(contact.body);
  add("policy", "contact-method", contactable, "Contact Us gives a way to reach you",
    contactable ? "Your Contact Us text includes a way to reach you." : "Your Contact Us text has no email address, phone number or link.",
    `Add your support email in ${PAGES_EDITOR}.`);
  const infoPagesLinked = /href=["']\/about["']/.test(input.footerSource) && /href=["']\/contact(?:-us)?["']/.test(input.footerSource);
  add("policy", "about-contact-own-pages", infoPagesLinked, "About and Contact Us open as their own pages",
    infoPagesLinked ? "About and Contact Us each have their own web address." : "Recommended: About and Contact Us open only as pop-up boxes, so they have no web address a Google reviewer can open directly.",
    "Ask for About and Contact Us to be given their own page addresses, like the Privacy Policy.");

  // Original content
  const starter = (Object.keys(VIBESAVE_PAGES) as (keyof typeof VIBESAVE_PAGES)[]).filter((key) => input.pages[key].body.trim() === VIBESAVE_PAGES[key].body.trim());
  const pageNames = { privacy: "Privacy Policy", about: "About", contact: "Contact Us" };
  add("content", "pages-own-words", starter.length === 0, "Information pages are written in your own words",
    starter.length === 0 ? "Privacy Policy, About and Contact Us all have your own text." : `Still showing the starter text: ${starter.map((key) => pageNames[key]).join(", ")}.`,
    `Replace the starter text in ${PAGES_EDITOR}.`);
  const hasGuide = /how it works|how to (?:use|download|save)|frequently asked|\bfaqs?\b|common questions/i.test(input.appSource);
  add("content", "home-guide", hasGuide, "Home page has written help for visitors",
    hasGuide ? "The home page includes a written guide or questions section." : "The home page shows the download tool but no written guide or questions section. Google often refuses pages that offer only a tool as “low value content”.",
    "Ask for a short “How it works” guide and common questions to be added to the home page.");
  const popUnders = popUnderNetworks(input.networks);
  add("content", "no-pop-unders", popUnders.length === 0, "No pop-under ads run beside Google's ads",
    popUnders.length === 0 ? "No switched-on ad card opens pop-unders." : `These ad cards open pop-unders: ${popUnders.map((network) => network.name || network.id).join(", ")}. Google's rules do not allow its ads on pages with pop-ups or pop-unders that get in the way of using the site.`,
    "Decide whether to switch these cards off (untick their pages in Admin → Ads) while Google reviews the site. Nothing is changed for you.");
  add("content", "google-content-review", "manual", "Google's own review of your content",
    "No tool can confirm this. Google's reviewers decide whether the site offers original, useful content and follows its rules on copyrighted material. Sites for downloading other people's videos are sometimes refused for this reason.");

  // Navigation
  const footerLinks = [["Privacy Policy", /Privacy Policy/], ["About", />\s*About\s*</], ["Contact Us", /Contact Us/]] as const;
  const missingLinks = footerLinks.filter(([, pattern]) => !pattern.test(input.footerSource)).map(([label]) => label);
  add("navigation", "footer-links", missingLinks.length === 0, "Every page links to Privacy Policy, About and Contact Us",
    missingLinks.length === 0 ? "The menu at the bottom of every page links to all three." : `The menu at the bottom of the page is missing: ${missingLinks.join(", ")}.`,
    "Ask for the missing links to be added to the bottom of the page.");
  const robots = input.live.robots;
  const robotsText = robots && robots.status === 200 && !isHtml(robots.body) ? robots.body : "";
  if (!robots) add("navigation", "robots-allows-google", "manual", "Google is allowed to read your site", LIVE_UNAVAILABLE);
  else add("navigation", "robots-allows-google", !robotsBlocksGoogle(robotsText), "Google is allowed to read your site",
    robotsBlocksGoogle(robotsText) ? "Your robots.txt file tells Google to stay out of the whole site, so it cannot be reviewed." : "Nothing in robots.txt stops Google from reading the site.",
    "Ask for the robots.txt file to be changed so Google can read the site.");
  const sitemap = input.live.sitemap;
  if (!sitemap || !site) add("navigation", "sitemap-own-pages", "manual", "Sitemap lists your own pages", LIVE_UNAVAILABLE);
  else {
    const sitemapHosts = [...sitemap.body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((match) => hostOf(match[1] ?? "")).filter(Boolean);
    const robotsSitemapHosts = [...robotsText.matchAll(/^\s*sitemap\s*:\s*(\S+)/gim)].map((match) => hostOf(match[1] ?? "")).filter(Boolean);
    const found = sitemap.status === 200 && !isHtml(sitemap.body) && sitemapHosts.length > 0;
    const foreign = [...new Set([...sitemapHosts, ...robotsSitemapHosts].filter((host) => !sameSite(host, site)))];
    add("navigation", "sitemap-own-pages", found && foreign.length === 0, "Sitemap lists your own pages",
      !found ? `Recommended: no sitemap was found at ${site}/sitemap.xml. A sitemap helps Google find your pages.`
        : foreign.length ? `Recommended: your sitemap points to another website (${foreign.join(", ")}) instead of ${site}, so it does not help Google find your pages.`
        : `Your sitemap lists pages on ${site}.`,
      `Ask for a sitemap that lists the pages of ${site}.`);
  }

  // AdSense code & ads.txt
  const adsense = adsenseNetwork(input.networks);
  const publisher = (adsense?.publisherId ?? "").trim().replace(/^ca-/i, "").toLowerCase();
  const validPublisher = /^pub-\d{10,20}$/.test(publisher);
  const client = `ca-${publisher}`;
  const scriptOk = !!adsense && validPublisher && /adsbygoogle\.js/i.test(adsense.snippet) && adsense.snippet.toLowerCase().includes(client);
  const onHome = !!adsense && adsense.placements.includes("home");
  add("adstxt", "adsense-code", scriptOk && onHome, "AdSense code is saved and switched on",
    !adsense ? "No Google AdSense card is saved." : !validPublisher ? "The AdSense card has no valid publisher ID (it looks like pub-1234567890123456)."
      : !scriptOk ? "The AdSense card does not contain Google's ad code for your publisher ID."
      : !onHome ? "The AdSense card is switched off for the homepage, so Google cannot see its code there."
      : `The AdSense code for ${publisher} is saved and runs on the homepage.`,
    "Use “Google AdSense quick setup” in Admin → Ads.");
  const metaIds = [...input.verification.matchAll(/google-adsense-account[^>]*content=["'](ca-pub-\d+)["']/gi)].map((match) => (match[1] ?? "").toLowerCase());
  add("adstxt", "adsense-meta", validPublisher && metaIds.includes(client), "Google's site ownership tag is on the home page",
    !validPublisher ? "Set up AdSense first, then this tag can be checked." : metaIds.includes(client) ? "The home page carries Google's ownership tag for your publisher ID." : "The home page does not carry Google's ownership tag for your publisher ID.",
    "Use “Google AdSense quick setup” in Admin → Ads.");
  const expected = `google.com, ${publisher}, DIRECT, f08c47fec0942fa0`;
  const hasLine = (text: string) => text.split(/\r?\n/).some((line) => line.replace(/#.*$/, "").replace(/\s+/g, " ").trim().toLowerCase() === expected.toLowerCase());
  add("adstxt", "ads-txt-saved", validPublisher && hasLine(input.adsTxt), "ads.txt has your Google line",
    !validPublisher ? "Set up AdSense first, then ads.txt can be checked." : hasLine(input.adsTxt) ? "Your saved ads.txt contains the Google line for your publisher ID." : `Your saved ads.txt is missing this line: ${expected}`,
    "Use “Google AdSense quick setup” in Admin → Ads to add it.");
  const liveAds = input.live.adsTxt;
  if (!liveAds || !site) add("adstxt", "ads-txt-live", "manual", "ads.txt can be opened on your live address", LIVE_UNAVAILABLE);
  else {
    const served = liveAds.status === 200 && !isHtml(liveAds.body);
    add("adstxt", "ads-txt-live", validPublisher && served && hasLine(liveAds.body), "ads.txt can be opened on your live address",
      !validPublisher ? "Set up AdSense first, then the live ads.txt can be checked."
        : !served ? `${site}/ads.txt did not return a text file${liveAds.status === 200 ? "" : ` (it answered ${liveAds.status})`}.`
        : hasLine(liveAds.body) ? `${site}/ads.txt is live and contains your Google line. Google can still show “Not found” for a few days until it reads the file again.`
        : `${site}/ads.txt is live but does not contain your Google line yet.`,
      "Save ads.txt again in Admin → Ads, wait a minute, then check again.");
  }
  return items;
}

export function summarizeReadiness(items: ReadinessItem[]): { ready: number; attention: number; manual: number; total: number } {
  const count = (status: ReadinessStatus) => items.filter((item) => item.status === status).length;
  return { ready: count("pass"), attention: count("attention"), manual: count("manual"), total: items.length };
}
