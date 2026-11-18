// Provider-independent sandbox contracts. Pellux AI never runs generated code
// locally: it delegates to an external isolated-container service (E2B,
// Daytona, or any adapter implementing this interface).

export interface SandboxFile {
  path: string;
  content: string;
}

export interface SandboxHandle {
  /** Provider-side sandbox identifier. */
  externalId: string;
  /** Public URL of the running preview, when the provider exposes one. */
  previewUrl: string | null;
  status: "starting" | "running" | "stopped" | "failed";
  logs: string;
  expiresAt?: string | undefined;
}

export interface SandboxProvider {
  readonly id: string;
  isConfigured(): boolean;
  /** Creates an isolated container, uploads files and starts the preview. */
  create(request: {
    files: SandboxFile[];
    /** Command that serves the app; adapters supply a safe default. */
    startCommand?: string | undefined;
    port?: number | undefined;
    timeoutSeconds?: number | undefined;
  }): Promise<SandboxHandle>;
  status(externalId: string): Promise<SandboxHandle>;
  stop(externalId: string): Promise<void>;
  /** Runs one shell command inside a running sandbox (owner terminal). */
  exec?(externalId: string, command: string): Promise<{ output: string; exitCode: number | null }>;
}

/** Limits applied before anything is sent to the sandbox provider. */
export const SANDBOX_LIMITS = {
  maxFiles: 1500,
  maxFileBytes: 2_000_000,
  maxTotalBytes: 20_000_000,
  defaultPort: 3000,
  timeoutSeconds: 600,
} as const;
