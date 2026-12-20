/** Connector list shown to project owners. Client-safe: holds names and descriptions only, never keys. */
export type ConnectorCategory = "data" | "auth" | "payments" | "developer" | "custom";
export type ConnectorTarget = "cloud" | "auth" | "secrets" | "services";

export type ConnectorCard = {
  id: string;
  name: string;
  description: string;
  category: ConnectorCategory;
  /** Always-on Pellux service, or one switched on in Admin. */
  enabled: boolean;
  /** Added by the Pellux admin. */
  fromAdmin: boolean;
  /** Where the project sets it up; absent for admin-only connectors. */
  target?: ConnectorTarget;
};

export type PublicConnector = { id: string; name: string; type: string };

export const CONNECTOR_CATEGORIES: { id: ConnectorCategory; label: string }[] = [
  { id: "data", label: "Data & storage" },
  { id: "auth", label: "Sign-in" },
  { id: "payments", label: "Payments" },
  { id: "developer", label: "Developer" },
  { id: "custom", label: "Custom" },
];

const BUILT_IN: ConnectorCard[] = [
  { id: "database", name: "Pellux Database", description: "Store and query your app's data", category: "data", enabled: true, fromAdmin: false, target: "cloud" },
  { id: "auth", name: "Pellux Auth", description: "Sign users in and manage accounts", category: "auth", enabled: true, fromAdmin: false, target: "auth" },
  { id: "storage", name: "Pellux Storage", description: "Upload and serve files", category: "data", enabled: true, fromAdmin: false, target: "cloud" },
  { id: "ai", name: "Pellux AI", description: "Generate text, images, audio and video", category: "developer", enabled: true, fromAdmin: false, target: "services" },
  { id: "github", name: "GitHub", description: "Send this project's files to a repository", category: "developer", enabled: false, fromAdmin: false, target: "services" },
  { id: "supabase", name: "Supabase", description: "Sign in to Supabase and connect a database you already have", category: "data", enabled: false, fromAdmin: false, target: "cloud" },
  { id: "stripe", name: "Stripe", description: "Accept one-time payments and subscriptions", category: "payments", enabled: false, fromAdmin: false, target: "services" },
  { id: "email", name: "Email", description: "Send email from your own sender domain", category: "developer", enabled: false, fromAdmin: false, target: "services" },
  { id: "mcp", name: "Developer APIs & MCP", description: "Let AI assistants and bots talk to this project", category: "developer", enabled: false, fromAdmin: false, target: "services" },
  { id: "secrets", name: "Secrets", description: "Private API keys for this project", category: "developer", enabled: false, fromAdmin: false, target: "secrets" },
];

const TYPE_CATEGORY: Record<string, ConnectorCategory> = { database: "data", oauth: "auth" };
const TYPE_TEXT: Record<string, string> = {
  api_key: "API key connector",
  webhook: "Webhook connector",
  oauth: "OAuth app",
  database: "Database connector",
  other: "Connector",
};

const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** What any signed-in account may learn about an Admin connector: its name and kind, only while enabled. */
export function publicConnectors(stored: unknown): PublicConnector[] {
  if (!Array.isArray(stored)) return [];
  const out: PublicConnector[] = [];
  for (const c of stored as Record<string, unknown>[]) {
    if (!c || c["enabled"] !== true) continue;
    const id = c["id"];
    const name = c["name"];
    if (typeof id !== "string" || typeof name !== "string" || !name.trim()) continue;
    out.push({ id, name: name.trim(), type: typeof c["type"] === "string" ? c["type"] : "other" });
  }
  return out;
}

/** Built-in cards plus Admin connectors; an Admin connector named like a built-in one marks that card instead of repeating it. */
export function connectorCatalog(admin: PublicConnector[]): ConnectorCard[] {
  const cards = BUILT_IN.map((c) => ({ ...c }));
  for (const a of admin) {
    const key = norm(a.name);
    const match = key ? cards.slice(0, BUILT_IN.length).find((c) => norm(c.name) === key || c.id === key) : undefined;
    if (match) {
      match.enabled = true;
      match.fromAdmin = true;
      continue;
    }
    cards.push({
      id: `admin-${a.id}`,
      name: a.name,
      description: `${TYPE_TEXT[a.type] ?? "Connector"} added in Admin`,
      category: TYPE_CATEGORY[a.type] ?? "custom",
      enabled: true,
      fromAdmin: true,
    });
  }
  return cards;
}

export function filterConnectors(cards: ConnectorCard[], filter: "all" | "enabled" | ConnectorCategory, search: string) {
  const q = search.trim().toLowerCase();
  return cards.filter(
    (c) =>
      (filter === "all" || (filter === "enabled" ? c.enabled : c.category === filter)) &&
      (!q || c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q)),
  );
}
