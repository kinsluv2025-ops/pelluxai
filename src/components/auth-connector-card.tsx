import { useState } from "react";
import { Copy, Check, UserRoundCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

const SNIPPET = `<!-- Email + Google sign-up using your own Supabase project -->
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
<script>
  // Paste your project URL and public (anon/publishable) key
  const sb = supabase.createClient("https://YOUR-PROJECT.supabase.co", "YOUR_PUBLIC_KEY");

  async function signUpEmail(email, password) {
    const { error } = await sb.auth.signUp({ email, password,
      options: { emailRedirectTo: location.origin } });
    alert(error ? error.message : "Check your email to confirm your account.");
  }
  async function signInEmail(email, password) {
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) alert(error.message);
  }
  async function signInGoogle() {
    await sb.auth.signInWithOAuth({ provider: "google",
      options: { redirectTo: location.origin } });
  }
  sb.auth.onAuthStateChange((_e, session) => {
    document.body.dataset.signedIn = session ? "yes" : "no";
  });
</script>`;

export function AuthConnectorCard() {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-xl border border-primary/40 bg-primary/5 p-4">
      <div className="flex flex-wrap items-start gap-3">
        <UserRoundCheck className="size-5 text-primary" />
        <div className="min-w-0 flex-1">
          <div className="font-medium">Sign-up & login (Email + Google)</div>
          <p className="text-sm text-muted-foreground">
            Add real user accounts to your project with Supabase Auth. Paste your Supabase project URL and
            public key into the snippet, then enable Email and Google in your Supabase Auth settings and add
            your published link as a redirect URL. Easiest: open a project → Settings → Supabase to connect it automatically.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => setOpen((v) => !v)}>
          {open ? "Hide code" : "Get code"}
        </Button>
      </div>
      {open && (
        <div className="relative mt-3">
          <Button
            size="sm"
            variant="secondary"
            className="absolute right-2 top-2"
            onClick={() => {
              void navigator.clipboard.writeText(SNIPPET);
              setCopied(true);
              toast.success("Copied");
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          </Button>
          <pre className="max-h-80 overflow-auto rounded-lg bg-muted p-3 text-xs">{SNIPPET}</pre>
        </div>
      )}
    </div>
  );
}
