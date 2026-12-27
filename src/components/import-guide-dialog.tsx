import { BookOpen } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

const SECTIONS: { title: string; points: string[] }[] = [
  {
    title: "1. Supabase backend",
    points: [
      "Open the project → Settings → Supabase.",
      "Paste your Project URL and publishable (anon) key. Pellux wires them into the app automatically.",
    ],
  },
  {
    title: "2. Custom backend (Node, Python, Go…)",
    points: [
      "Replace any localhost URLs (e.g. http://localhost:5000) in the code with your live API address.",
      "Enable CORS on your server for https://pelluxai.com and your custom domain.",
    ],
  },
  {
    title: "3. Firebase",
    points: [
      "Keep your Firebase web config (apiKey, authDomain, projectId…) in the code — these are public keys.",
      "In Firebase Console → Authentication → Authorized domains, add pelluxai.com and your custom domain.",
    ],
  },
  {
    title: "4. Clerk, Auth0 or other sign-in services",
    points: [
      "Use only the publishable key / client ID in the app.",
      "Add https://pelluxai.app/p/your-slug and your domain to the allowed callback URLs and origins.",
      "Or switch to Pellux sign-in: Settings → Auth gives email, phone, Google and Apple with no setup.",
    ],
  },
  {
    title: "5. Stripe, Mapbox, Algolia and other APIs",
    points: [
      "Browser SDKs work as-is with their publishable keys (pk_…, public tokens).",
      "Never put secret keys (sk_…, exchange secrets) in code — enter them in your app's settings after signing in.",
    ],
  },
  {
    title: "6. What Pellux handles for you",
    points: [
      "React, TypeScript and Tailwind files compile automatically in the preview.",
      "npm packages load automatically; page links and routing work inside the preview.",
    ],
  },
  {
    title: "7. Go live",
    points: [
      "Click Publish to get pelluxai.app/p/your-slug.",
      "Connect your own domain in Settings → Domains, and see sign-ups in Settings → Admin.",
    ],
  },
];

export function ImportGuideDialog({ size = "sm", iconOnly = false }: { size?: "sm" | "default"; iconOnly?: boolean }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size={iconOnly ? "icon" : size} variant="outline" aria-label="Docs" title="Docs">
          <BookOpen className="size-4" />{!iconOnly && " Docs"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Make an imported project work</DialogTitle>
          <DialogDescription>What to set up after importing from GitHub, ZIP or another platform.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 text-sm">
          {SECTIONS.map((s) => (
            <section key={s.title} className="space-y-1">
              <h3 className="font-medium">{s.title}</h3>
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                {s.points.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <a href="/docs" target="_blank" rel="noreferrer" className="text-sm font-medium text-primary hover:underline">
          Open full docs: sign-in, domains, functions, MCP and more →
        </a>
      </DialogContent>
    </Dialog>
  );
}
