import { AsyncLocalStorage } from "node:async_hooks";

type Ctx = { waitUntil?: (p: Promise<unknown>) => void };
export const requestCtx = new AsyncLocalStorage<Ctx>();

/** Keeps a promise running after the visitor disconnects (Worker waitUntil); no-op elsewhere. */
export function keepAlive<T>(work: Promise<T>): Promise<T> {
  try { requestCtx.getStore()?.waitUntil?.(work.catch(() => undefined)); } catch { /* not in a Worker */ }
  return work;
}
