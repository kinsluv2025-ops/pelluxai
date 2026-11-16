/** Published-page hardening used when an owner turns on "Make the live site harder to read". */
const DETER = `<script>(function(){var b=function(e){e.preventDefault();return false};document.addEventListener("contextmenu",b);document.addEventListener("keydown",function(e){var k=(e.key||"").toLowerCase();if(k==="f12"||((e.ctrlKey||e.metaKey)&&(k==="u"||k==="s"))||((e.ctrlKey||e.metaKey)&&e.shiftKey&&(k==="i"||k==="j"||k==="c")))b(e)});})();</script>`;

export function protectPublishedHtml(html: string): string {
  const stripped = html
    .replace(/\/\/[#@]\s*sourceMappingURL=[^\s'"<]*/g, "")
    .replace(/\/\*[#@]\s*sourceMappingURL=[^*]*\*\//g, "")
    .replace(/<!--(?!\[if)[\s\S]*?-->/g, "");
  return /<\/head>/i.test(stripped) ? stripped.replace(/<\/head>/i, `${DETER}</head>`) : DETER + stripped;
}
