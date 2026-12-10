/** Opt-in only: keep owner-managed snippets inert until the app's consent controller permits them. */
export function gateProjectConsentHtml(html: string): string {
  if (!/<meta\s+name=["']vibesave-consent["']\s+content=["']1["']\s*\/?\s*>/i.test(html)) return html;
  return html.replace(/(<!-- pellux-custom-ads:start -->)([\s\S]*?)(<!-- pellux-custom-ads:end -->)/g,
    (_, start: string, code: string, end: string) => /<template\s+data-consent-purpose=["']advertising["']/i.test(code)
      ? `${start}${code}${end}`
      : `${start}<template data-consent-purpose="advertising">${code}</template>${end}`);
}
