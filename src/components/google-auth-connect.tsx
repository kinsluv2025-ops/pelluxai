import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { getProject, saveProjectFile } from "@/lib/app.functions";

const MARK = "<!-- pellux-google-auth -->";

export function injectGoogleAuth(html: string, projectId: string) {
  if (html.includes(MARK)) return html;
  const sdk = html.includes("pellux-auth.js")
    ? ""
    : `<script src="https://pelluxai.com/pellux-auth.js" data-project="${projectId}"></script>\n`;
  const widget = `${MARK}
${sdk}<div id="pellux-google-bar" style="position:fixed;top:12px;right:12px;z-index:9999;font-family:system-ui,sans-serif"></div>
<script>
(function(){
  var bar=document.getElementById("pellux-google-bar");
  function render(u){
    bar.innerHTML="";
    var b=document.createElement("button");
    b.style.cssText="display:flex;align-items:center;gap:8px;padding:8px 14px;border-radius:999px;border:1px solid #ddd;background:#fff;color:#222;font-size:14px;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.15)";
    if(u){ b.textContent=(u.email||u.displayName||"Signed in")+" · Sign out"; b.onclick=function(){PelluxAuth.signOut().then(function(){render(null)})}; }
    else { b.innerHTML='<svg width="16" height="16" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.7-.4-4z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C41 35.4 44 30.1 44 24c0-1.3-.1-2.7-.4-4z"/></svg>Continue with Google';
      b.onclick=function(){PelluxAuth.signInWithGoogle().then(render).catch(function(e){alert(e.message)})}; }
    bar.appendChild(b);
  }
  function start(){ if(!window.PelluxAuth) return setTimeout(start,100); PelluxAuth.ready.then(render); PelluxAuth.onChange(render); }
  start();
})();
</script>
`;
  if (/<\/body>/i.test(html)) return html.replace(/<\/body>/i, `${widget}</body>`);
  return html + widget;
}

export function GoogleAuthConnect({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [on, setOn] = useState(false);

  useEffect(() => {
    void getProject({ data: { id: projectId } })
      .then((r) => setOn(Boolean(r.files.find((f) => f.path === "index.html")?.content.includes(MARK))))
      .catch(() => {});
  }, [projectId]);

  const connect = async () => {
    setBusy(true);
    try {
      const { files } = await getProject({ data: { id: projectId } });
      const index = files.find((f) => f.path === "index.html");
      if (!index) throw new Error("This project has no index.html page to add sign-in to.");
      await saveProjectFile({ data: { projectId, path: "index.html", content: injectGoogleAuth(index.content, projectId) } });
      await queryClient.invalidateQueries({ queryKey: ["project", projectId] });
      setOn(true);
      toast.success("Google sign-in added. Refresh the preview to see it.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not add Google sign-in.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center gap-2 font-medium">
        Google sign-in
        {on && (
          <span className="ml-auto flex items-center gap-1 text-xs text-primary">
            <CheckCircle2 className="size-3.5" /> Enabled
          </span>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        One click adds a "Continue with Google" button to this app. No Google setup needed — accounts are saved
        on Pellux and work on every device.
      </p>
      <Button size="sm" onClick={connect} disabled={busy || on}>
        {busy && <Loader2 className="size-4 animate-spin" />}
        {on ? "Google sign-in is on" : "Add Google sign-in"}
      </Button>
    </div>
  );
}
