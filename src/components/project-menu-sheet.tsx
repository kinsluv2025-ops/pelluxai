import { useState, type ComponentType } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft, Bot, Cloud, ChartLine, Copy, CreditCard, Database, FileText, Globe, HardDrive, Mail, Menu,
  PencilLine, Plug, Sparkles, Users,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { BuildPanel, DatabasePanel, SecurityPanel, SeoPanel, StoragePanel } from "@/components/project-health-panels";
import { ProjectAuthSettings } from "@/components/project-auth-settings";
import { SITE_URL } from "@/lib/site";
import { ProjectEmailDomain } from "@/components/project-email-domain";
import { ProjectCustomTags } from "@/components/project-custom-tags";

type Section =
  | "cloud" | "analytics" | "database" | "users" | "storage" | "ai" | "agents" | "payments" | "emails" | "tags";

type Item = { id: string; label: string; icon: ComponentType<{ className?: string }> };

const TOP: Item[] = [
  { id: "drafts", label: "Drafts", icon: PencilLine },
  { id: "files", label: "Files", icon: FileText },
];
const MAIN: Item[] = [
  { id: "cloud", label: "Cloud", icon: Cloud },
  { id: "analytics", label: "Analytics", icon: ChartLine },
  { id: "database", label: "Database", icon: Database },
  { id: "users", label: "Users", icon: Users },
  { id: "storage", label: "Storage", icon: HardDrive },
  { id: "ai", label: "AI", icon: Sparkles },
  { id: "agents", label: "Agent integrations", icon: Bot },
  { id: "payments", label: "Payments", icon: CreditCard },
  { id: "emails", label: "Emails", icon: Mail },
  { id: "domains", label: "Domains", icon: Globe },
  { id: "tags", label: "HilltopAds · Tags & files", icon: FileText },
  { id: "connectors", label: "Integrations", icon: Plug },
];

function CopyRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1">
      <p className="text-xs text-muted-foreground">{label}</p>
      <button
        type="button"
        className="flex w-full items-center gap-2 rounded-md border border-border bg-muted/40 px-2 py-1.5 text-left font-mono text-xs"
        onClick={() => { void navigator.clipboard.writeText(value); toast.success("Copied"); }}
      >
        <span className="min-w-0 flex-1 break-all">{value}</span>
        <Copy className="size-3.5 shrink-0 opacity-60" />
      </button>
    </div>
  );
}

export function ProjectConnectionSection({ section, projectId }: { section: Section; projectId: string }) {
  const fnBase = `${SITE_URL}/api/public/project-fn/${projectId}`;
  switch (section) {
    case "tags":
      return <ProjectCustomTags projectId={projectId} />;
    case "cloud":
      return (
        <div className="space-y-6">
          <p className="text-sm text-muted-foreground">Your app's Pellux Cloud: saved data, files and bot settings in one place.</p>
          <DatabasePanel projectId={projectId} />
          <StoragePanel projectId={projectId} />
          <CopyRow label="Bot settings address" value={`${fnBase}/bot-control`} />
        </div>
      );
    case "analytics":
      return <div className="space-y-6"><BuildPanel projectId={projectId} /><SeoPanel projectId={projectId} /><SecurityPanel projectId={projectId} /></div>;
    case "database":
      return <DatabasePanel projectId={projectId} />;
    case "storage":
      return <StoragePanel projectId={projectId} />;
    case "users":
      return <ProjectAuthSettings projectId={projectId} />;
    case "ai":
      return (
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">Your app uses Pellux AI automatically. No API keys needed — usage comes from your Pellux credits.</p>
        </div>
      );
    case "agents":
      return (
        <div className="space-y-4 text-sm">
          <p className="text-muted-foreground">Let AI assistants and bots talk to this project.</p>
          <CopyRow label="Pellux MCP server (for Claude, Cursor and others)" value={`${SITE_URL}/mcp`} />
          <CopyRow label="Project functions address" value={`${fnBase}/<function-name>`} />
          <Button asChild size="sm" variant="outline"><Link to="/docs">Open developer docs</Link></Button>
        </div>
      );
    case "payments":
      return (
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">Take payments in your app with a Stripe payment link or checkout button.</p>
          <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
            <li>Create a product and payment link in your Stripe account.</li>
            <li>Ask the project chat: “Add a Buy button that opens my Stripe link …”.</li>
            <li>Publish the project so customers can pay.</li>
          </ol>
          <p className="text-xs text-muted-foreground">Your Pellux credits are separate — buy them on the Pricing page.</p>
          <Button asChild size="sm" variant="outline"><Link to="/pricing">Pellux pricing</Link></Button>
        </div>
      );
    case "emails":
      return (
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">Each app gets its own sender: emails show your app's name and come from noreply@pelluxai.com.</p>
          <CopyRow label="Sender address" value="Your app name <noreply@pelluxai.com>" />
          <p className="text-muted-foreground">Emails your app sends automatically:</p>
          <ul className="space-y-2">
            {["6-digit sign-up code", "Password reset code", "Welcome to your app"].map((t) => (
              <li key={t} className="flex items-center gap-2 rounded-md border border-border p-2"><Mail className="size-4 text-primary" />{t}</li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">Turn email codes on or off in Users.</p>
          <ProjectEmailDomain projectId={projectId} />
        </div>
      );
  }
}

export function ProjectMenuSheet({
  projectId,
  onDrafts,
  onFiles,
  onDomains,
  onIntegrations,
}: {
  projectId: string;
  onDrafts: () => void;
  onFiles: () => void;
  onDomains: () => void;
  onIntegrations: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState<Section | null>(null);
  const current = MAIN.find((i) => i.id === section);

  const pick = (id: string) => {
    if (id === "drafts" || id === "files" || id === "domains") {
      setOpen(false);
      setTimeout(() => (id === "drafts" ? onDrafts() : id === "files" ? onFiles() : onDomains()), 150);
      return;
    }
    if (["connectors", "cloud", "database", "users", "storage", "ai", "agents", "payments", "emails"].includes(id)) {
      setOpen(false);
      onIntegrations();
      return;
    }
    setSection(id as Section);
  };

  const row = (i: Item) => {
    const Icon = i.icon;
    const cls = "flex w-full items-center gap-4 rounded-lg px-3 py-3 text-left text-base hover:bg-accent";
    return (
      <button key={i.id} type="button" className={cls} onClick={() => pick(i.id)}>
        <Icon className="size-5" />{i.label}
      </button>
    );
  };

  return (
    <Sheet open={open} onOpenChange={(o) => { setOpen(o); if (!o) setSection(null); }}>
      <SheetTrigger asChild>
        <Button size="icon" variant="outline" aria-label="Project menu" title="Menu">
          <Menu className="size-4" />
        </Button>
      </SheetTrigger>
      <SheetContent side="bottom" className="max-h-[90dvh] overflow-y-auto rounded-t-2xl">
        <SheetHeader className="text-left">
          {current ? (
            <button type="button" className="flex items-center gap-2 text-sm text-muted-foreground" onClick={() => setSection(null)}>
              <ArrowLeft className="size-4" /> Back
            </button>
          ) : null}
          <SheetTitle>{current ? current.label : "Project"}</SheetTitle>
        </SheetHeader>
        {section ? (
          <div className="px-4 pb-6"><ProjectConnectionSection section={section} projectId={projectId} /></div>
        ) : (
          <nav className="px-2 pb-6">
            {TOP.map(row)}
            <hr className="my-2 border-border" />
            {MAIN.filter((i) => !["cloud", "database", "users", "storage", "ai", "agents", "payments", "emails"].includes(i.id)).map(row)}
          </nav>
        )}
      </SheetContent>
    </Sheet>
  );
}
