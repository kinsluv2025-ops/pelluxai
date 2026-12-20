import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bot, CreditCard, Database, Github, HardDrive, KeyRound, Mail, Plug, Search, Sparkles, Users } from "lucide-react";

import { Input } from "@/components/ui/input";
import { listAvailableConnectors } from "@/lib/connectors.functions";
import { CONNECTOR_CATEGORIES, connectorCatalog, filterConnectors, type ConnectorCard, type ConnectorCategory, type ConnectorTarget } from "@/lib/connectors";

const ICONS: Record<string, typeof Plug> = {
  database: Database, auth: Users, storage: HardDrive, ai: Sparkles, github: Github,
  supabase: Database, stripe: CreditCard, email: Mail, mcp: Bot, secrets: KeyRound,
};
type Filter = "all" | "enabled" | ConnectorCategory;

/** Searchable list of project connectors, including the ones switched on in Admin (names only). */
export function ConnectorsDirectory({ onOpen, hint }: { onOpen?: (target: ConnectorTarget) => void; hint?: string }) {
  const admin = useQuery({ queryKey: ["connectors", "available"], queryFn: () => listAvailableConnectors() });
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const cards = useMemo(() => connectorCatalog(admin.data?.connectors ?? []), [admin.data]);
  const shown = filterConnectors(cards, filter, search);
  const used = new Set(cards.map((c) => c.category));
  const pills: { id: Filter; label: string }[] = [
    { id: "all", label: "All connectors" },
    { id: "enabled", label: "Enabled" },
    ...CONNECTOR_CATEGORIES.filter((c) => used.has(c.id)),
  ];

  const body = (c: ConnectorCard) => {
    const Icon = ICONS[c.id] ?? Plug;
    return (
      <>
        <span className="relative grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <Icon className="size-5" />
          {c.enabled && <span className="absolute -right-1 -top-1 size-3 rounded-full border-2 border-card bg-green-500" aria-hidden />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate font-medium">{c.name}</span>
            {c.fromAdmin && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">Added in Admin</span>}
          </span>
          <span className="block truncate text-sm text-muted-foreground">{c.description}</span>
        </span>
        <span className="sr-only">{c.enabled ? "Enabled" : "Not set up"}</span>
      </>
    );
  };
  const row = "flex w-full items-center gap-3 rounded-xl border border-border bg-card p-3 text-left";

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="pl-9" placeholder="Search connectors" aria-label="Search connectors" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="flex gap-1 overflow-x-auto rounded-full border border-border p-1" role="group" aria-label="Connector filter">
        {pills.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={filter === p.id}
            onClick={() => setFilter(p.id)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-sm ${filter === p.id ? "bg-secondary font-medium text-secondary-foreground" : "text-muted-foreground"}`}
          >
            {p.label}
          </button>
        ))}
      </div>
      {admin.isError && <p role="alert" className="text-sm text-destructive">Connectors added in Admin could not be loaded. Reload to try again.</p>}
      <ul className="space-y-2" aria-label="Connectors">
        {shown.map((c) => {
          const target = c.target;
          return (
            <li key={c.id}>
              {onOpen && target ? (
                <button type="button" className={`${row} transition hover:border-primary/50`} onClick={() => onOpen(target)}>{body(c)}</button>
              ) : (
                <div className={row}>{body(c)}</div>
              )}
            </li>
          );
        })}
      </ul>
      {shown.length === 0 && <p className="text-sm text-muted-foreground">No connectors match.</p>}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
