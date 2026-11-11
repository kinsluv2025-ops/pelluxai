export const CODING_PROVIDERS = ["openai", "gemini", "grok", "lovable"] as const;
export type CodingProvider = (typeof CODING_PROVIDERS)[number];
export interface BuilderControls {
  enabled: boolean;
  providers: Record<CodingProvider, boolean>;
}
export function builderControlsFrom(blob: Record<string, unknown>): BuilderControls {
  const saved = blob["builderControls"] as Partial<BuilderControls> | undefined;
  return {
    enabled: saved?.enabled !== false,
    providers: Object.fromEntries(CODING_PROVIDERS.map((p) => [p, saved?.providers?.[p] !== false])) as Record<CodingProvider, boolean>,
  };
}
export function assertBuilderEnabled(controls: BuilderControls) {
  if (!controls.enabled) throw new Error("Project AI is turned off by an administrator. Your files have not been changed.");
}