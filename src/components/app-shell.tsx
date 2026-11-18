import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  MessageSquare,
  ImageIcon,
  Clapperboard,
  Code2,
  FolderKanban,
  History,
  Play,
  Gauge,
  KeyRound,
  Settings,
  Shield,
  LogOut,
  Menu,
  X,
  Store,
} from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { CreditBadge } from "@/components/credit-badge";
import { BrandLogo } from "@/components/brand-logo";
import { NotificationsBell } from "@/components/notifications-bell";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/chat", label: "Chat", icon: MessageSquare },
  { to: "/images", label: "Image Studio", icon: ImageIcon },
  { to: "/videos", label: "Video & Audio", icon: Clapperboard },
  { to: "/code", label: "Code", icon: Code2 },
  { to: "/run", label: "Run", icon: Play },
  { to: "/projects", label: "Projects", icon: FolderKanban },
  { to: "/marketplace", label: "Marketplace", icon: Store },
  { to: "/usage", label: "AI usage", icon: Gauge },
  { to: "/developer", label: "Developer API key", icon: KeyRound },
  { to: "/history", label: "History", icon: History },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;

const BOTTOM_NAV = [
  { to: "/chat", label: "Chat", icon: MessageSquare },
  { to: "/images", label: "Image", icon: ImageIcon },
  { to: "/run", label: "Run", icon: Play },
  { to: "/projects", label: "Projects", icon: FolderKanban },
] as const;

export function ClickLogo({ className }: { className?: string }) {
  return <BrandLogo {...(className ? { className } : {})} imageClassName="h-9 max-w-32" />;
}

export type AdminStatus = "loading" | "admin" | "none" | "error";

export function AppShell({
  children,
  isAdmin,
  adminStatus = isAdmin ? "admin" : "none",
  onRetryAdmin,
  adminRetrying,
}: {
  children: ReactNode;
  isAdmin?: boolean;
  adminStatus?: AdminStatus;
  onRetryAdmin?: () => void;
  adminRetrying?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null));
  }, []);

  useEffect(() => setOpen(false), [pathname]);

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", search: { mode: "signin" }, replace: true });
  }

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-border bg-card transition-transform md:static md:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex items-center justify-between px-4 py-4">
          <Link to="/chat">
            <ClickLogo />
          </Link>
          <button
            className="md:hidden"
            onClick={() => setOpen(false)}
            aria-label="Close navigation"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="px-3">
          <div className="flex items-center gap-1">
            <Button asChild className="flex-1 justify-start" size="sm">
              <Link to="/chat" search={{ c: undefined }}>
                <MessageSquare className="size-4" /> New chat
              </Link>
            </Button>
            <NotificationsBell />
          </div>
        </div>

        <nav className="mt-4 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
          {NAV.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                (pathname.startsWith(item.to) || (item.to === "/videos" && pathname.startsWith("/voice"))) && "bg-accent text-foreground",
              )}
            >
              <item.icon className="size-4" aria-hidden />
              {item.label}
            </Link>
          ))}
          {isAdmin && (
            <Link
              to="/admin"
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
                pathname.startsWith("/admin") && "bg-accent text-foreground",
              )}
            >
              <Shield className="size-4" aria-hidden />
              Admin
            </Link>
          )}
          {adminStatus === "error" && (
            <button
              type="button"
              onClick={onRetryAdmin}
              disabled={adminRetrying}
              className="flex items-center gap-2 rounded-lg border border-destructive/40 px-3 py-2 text-left text-xs text-destructive"
            >
              <Shield className="size-4 shrink-0" aria-hidden />
              {adminRetrying ? "Rechecking admin access…" : "Admin check failed — retry"}
            </button>
          )}
        </nav>

        <div className="border-t border-border p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate px-1 text-xs text-muted-foreground">{email ?? "Signed in"}</p>
            <CreditBadge />
          </div>
          <Button variant="ghost" size="sm" className="mt-2 w-full justify-start" onClick={signOut}>
            <LogOut className="size-4" /> Sign out
          </Button>
        </div>
      </aside>

      {open && (
        <div
          className="fixed inset-0 z-30 bg-black/60 md:hidden"
          onClick={() => setOpen(false)}
          aria-hidden
        />
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-border px-4 py-3 md:hidden">
          <button onClick={() => setOpen(true)} aria-label="Open navigation">
            <Menu className="size-5" />
          </button>
          <ClickLogo />
          <div className="ml-auto flex items-center gap-1"><NotificationsBell /><CreditBadge /></div>
          {isAdmin && (
            <Link
              to="/admin"
              className="ml-auto flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted-foreground"
            >
              <Shield className="size-4" aria-hidden />
              Admin
            </Link>
          )}
          {adminStatus === "error" && (
            <button
              type="button"
              onClick={onRetryAdmin}
              disabled={adminRetrying}
              className="ml-auto flex items-center gap-1.5 rounded-lg border border-destructive/40 px-2.5 py-1.5 text-xs text-destructive"
            >
              <Shield className="size-4" aria-hidden />
              {adminRetrying ? "Checking…" : "Retry admin"}
            </button>
          )}
        </header>

        <main className="min-w-0 flex-1 pb-20 md:pb-0">{children}</main>

        {/* Mobile bottom bar — Admin panel always within thumb reach */}
        <nav
          className={cn(
            "fixed inset-x-0 bottom-0 z-20 flex items-stretch border-t border-border bg-card/95 backdrop-blur md:hidden",
            open && "hidden",
          )}
        >
          {BOTTOM_NAV.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={cn(
                "flex flex-1 flex-col items-center gap-1 py-2 text-[10px] text-muted-foreground",
                pathname.startsWith(item.to) && "text-foreground",
              )}
            >
              <item.icon className="size-5" aria-hidden />
              {item.label}
            </Link>
          ))}
          {isAdmin && (
            <Link
              to="/admin"
              className={cn(
                "flex flex-1 flex-col items-center gap-1 py-2 text-[10px] text-muted-foreground",
                pathname.startsWith("/admin") && "text-foreground",
              )}
            >
              <Shield className="size-5" aria-hidden />
              Admin
            </Link>
          )}
          {adminStatus === "error" && (
            <button
              type="button"
              onClick={onRetryAdmin}
              disabled={adminRetrying}
              className="flex flex-1 flex-col items-center gap-1 py-2 text-[10px] text-destructive"
            >
              <Shield className="size-5" aria-hidden />
              {adminRetrying ? "Checking…" : "Retry"}
            </button>
          )}
        </nav>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="grid place-items-center rounded-xl border border-dashed border-border p-10 text-center">
      <div className="max-w-md">
        <h2 className="text-base font-medium">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        {children && <div className="mt-4">{children}</div>}
      </div>
    </div>
  );
}

export function ErrorState({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive-foreground">
      {message}
    </div>
  );
}

export function PageHeader({ title, description }: { title: string; description?: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
    </div>
  );
}
