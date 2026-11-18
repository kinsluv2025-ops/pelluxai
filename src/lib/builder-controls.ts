export const CODING_PROVIDERS = ["openai", "gemini", "grok", "lovable"] as const;
export type CodingProvider = (typeof CODING_PROVIDERS)[number];
export interface BuilderControls {
  enabled: boolean;
  providers: Record<CodingProvider, boolean>;
  /** Which AI answers builds first; the others stay as backups. */
  primary?: PrimaryBuilder;
}
export const PRIMARY_BUILDERS = ["grok", "openai", "gemini", "platform"] as const;
export type PrimaryBuilder = (typeof PRIMARY_BUILDERS)[number];
export function primaryBuilderFrom(blob: Record<string, unknown>): PrimaryBuilder {
  const p = (blob["builderControls"] as { primary?: string } | undefined)?.primary;
  return (PRIMARY_BUILDERS as readonly string[]).includes(p ?? "") ? (p as PrimaryBuilder) : "grok";
}
export function builderControlsFrom(blob: Record<string, unknown>): BuilderControls {
  const saved = blob["builderControls"] as Partial<BuilderControls> | undefined;
  return {
    enabled: saved?.enabled !== false,
    providers: Object.fromEntries(CODING_PROVIDERS.map((p) => [p, saved?.providers?.[p] !== false])) as Record<CodingProvider, boolean>,
    primary: primaryBuilderFrom(blob),
  };
}
export function assertBuilderEnabled(controls: BuilderControls) {
  if (!controls.enabled) throw new Error("Project AI is turned off by an administrator. Your files have not been changed.");
}