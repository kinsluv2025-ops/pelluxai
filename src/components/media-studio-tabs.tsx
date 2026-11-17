import { Link, useRouterState } from "@tanstack/react-router";
import { Mic, Video } from "lucide-react";
import { cn } from "@/lib/utils";

/** Switches between the Video and Audio halves of the combined Video & Audio studio. */
export function MediaStudioTabs() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const tabs = [
    { to: "/videos", label: "Video", icon: Video },
    { to: "/voice", label: "Audio", icon: Mic },
  ] as const;
  return (
    <div className="mb-4 inline-flex rounded-lg border border-border bg-card p-1" role="tablist">
      {tabs.map((t) => (
        <Link
          key={t.to}
          to={t.to}
          role="tab"
          aria-selected={pathname.startsWith(t.to)}
          className={cn(
            "flex items-center gap-2 rounded-md px-4 py-1.5 text-sm text-muted-foreground transition",
            pathname.startsWith(t.to) && "bg-accent text-foreground",
          )}
        >
          <t.icon className="size-4" /> {t.label}
        </Link>
      ))}
    </div>
  );
}
