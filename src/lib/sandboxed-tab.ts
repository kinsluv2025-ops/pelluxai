/**
 * Opens untrusted HTML (project previews, playground code) in a new tab
 * without letting it run as Pellux AI.
 *
 * A blob: URL inherits the opener's origin, so opening raw project HTML that
 * way would let its scripts read the signed-in Pellux AI session. Instead the
 * tab gets a script-free wrapper page whose only content is an opaque-origin
 * sandboxed frame holding the HTML.
 */
const SANDBOX = "allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox";

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function sandboxedTabDocument(html: string, title = "Preview"): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeAttr(title)}</title><style>html,body{margin:0;height:100%;background:#fff}iframe{border:0;width:100%;height:100%;display:block}</style></head><body><iframe sandbox="${SANDBOX}" allow="camera; microphone; autoplay; fullscreen" referrerpolicy="no-referrer" srcdoc="${escapeAttr(html)}"></iframe></body></html>`;
}

export function openSandboxedTab(html: string, title?: string): void {
  const url = URL.createObjectURL(new Blob([sandboxedTabDocument(html, title)], { type: "text/html" }));
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
