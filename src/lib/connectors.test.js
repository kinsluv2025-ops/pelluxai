import { describe, it, expect } from "vitest";
import { connectorCatalog, filterConnectors, publicConnectors } from "./connectors";

const stored = [
  { id: "github-ab12", name: "GitHub", type: "oauth", baseUrl: "https://api.github.com", secret: "ghp_private", enabled: true },
  { id: "slack-cd34", name: "Slack", type: "webhook", baseUrl: "https://hooks.slack.com/x", secret: "s3cret", enabled: true },
  { id: "off-ef56", name: "Hidden", type: "api_key", baseUrl: "", secret: "k", enabled: false },
];

describe("connectors shown to project owners", () => {
  it("shares only the name and kind of enabled Admin connectors", () => {
    const list = publicConnectors(stored);
    expect(list).toEqual([
      { id: "github-ab12", name: "GitHub", type: "oauth" },
      { id: "slack-cd34", name: "Slack", type: "webhook" },
    ]);
    expect(JSON.stringify(list)).not.toMatch(/ghp_private|s3cret|hooks\.slack|api\.github/);
  });

  it("returns nothing for missing or malformed settings", () => {
    expect(publicConnectors(undefined)).toEqual([]);
    expect(publicConnectors([null, { id: 1, name: "x", enabled: true }, { id: "a", name: " ", enabled: true }])).toEqual([]);
  });

  it("shows an Admin connector in the list, and marks a built-in one instead of repeating it", () => {
    const cards = connectorCatalog(publicConnectors(stored));
    expect(cards.filter((c) => c.name === "GitHub")).toHaveLength(1);
    expect(cards.find((c) => c.id === "github")).toMatchObject({ enabled: true, fromAdmin: true });
    expect(cards.find((c) => c.name === "Slack")).toMatchObject({ enabled: true, fromAdmin: true });
    expect(cards.some((c) => c.name === "Hidden")).toBe(false);
    expect(connectorCatalog([]).find((c) => c.id === "github")).toMatchObject({ enabled: false, fromAdmin: false });
  });

  it("keeps one card when two Admin connectors share a built-in name", () => {
    const twice = [{ id: "a", name: "GitHub", type: "oauth" }, { id: "b", name: "github", type: "api_key" }];
    expect(connectorCatalog(twice).filter((c) => c.name === "GitHub")).toHaveLength(1);
    const custom = [{ id: "a", name: "Slack", type: "webhook" }, { id: "b", name: "Slack", type: "webhook" }];
    expect(connectorCatalog(custom).filter((c) => c.name === "Slack")).toHaveLength(2);
  });

  it("filters by enabled and by search text", () => {
    const cards = connectorCatalog(publicConnectors(stored));
    expect(filterConnectors(cards, "enabled", "").every((c) => c.enabled)).toBe(true);
    expect(filterConnectors(cards, "all", "slack").map((c) => c.name)).toEqual(["Slack"]);
  });
});
