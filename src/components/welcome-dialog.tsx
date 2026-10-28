import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ImageIcon, LayoutGrid, MessageSquare, PlaySquare, Sparkles } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { sendWelcomeEmail } from "@/lib/welcome.functions";

const FEATURES = [
  { icon: MessageSquare, title: "AI Chat", body: "Ask anything. Turn on Deep Thinking for harder questions.", to: "/chat" },
  { icon: ImageIcon, title: "Image Studio", body: "Create and edit pictures from a short description.", to: "/images" },
  { icon: PlaySquare, title: "Video Studio", body: "Turn your ideas into short videos.", to: "/videos" },
  { icon: LayoutGrid, title: "Projects", body: "Build, preview and publish apps in one click.", to: "/projects" },
] as const;

/** First-login welcome: shows once per account on this device and sends the welcome email. */
export function WelcomeDialog() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void supabase.auth.getUser().then(({ data }) => {
      const id = data.user?.id;
      if (!id || cancelled) return;
      const key = `pellux-welcomed-${id}`;
      try {
        if (localStorage.getItem(key)) return;
        localStorage.setItem(key, "1");
      } catch {}
      // Only greet accounts created in the last 7 days.
      const created = data.user?.created_at ? Date.parse(data.user.created_at) : 0;
      if (Date.now() - created > 7 * 864e5) return;
      setOpen(true);
      void sendWelcomeEmail().catch(() => {});
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary/15 text-primary">
            <Sparkles className="h-6 w-6" />
          </div>
          <DialogTitle className="text-center text-2xl">Welcome to Pellux AI</DialogTitle>
          <DialogDescription className="text-center">
            You get <span className="font-semibold text-foreground">15 free credits every day</span>. Here is what you can do:
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          {FEATURES.map((f) => (
            <Link
              key={f.title}
              to={f.to}
              onClick={() => setOpen(false)}
              className="flex items-start gap-3 rounded-lg border border-border bg-card p-3 transition-colors hover:bg-accent"
            >
              <f.icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
              <div>
                <div className="text-sm font-medium">{f.title}</div>
                <div className="text-xs text-muted-foreground">{f.body}</div>
              </div>
            </Link>
          ))}
        </div>
        <div className="flex gap-2 pt-2">
          <Button variant="outline" className="flex-1" asChild>
            <Link to="/pricing" onClick={() => setOpen(false)}>See plans</Link>
          </Button>
          <Button className="flex-1" onClick={() => setOpen(false)}>Get started</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
