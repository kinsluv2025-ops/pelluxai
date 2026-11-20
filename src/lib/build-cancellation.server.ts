/** Durable cancellation is checked on every server, not tied to a disconnected browser. */
export function watchBuildCancellation(check: () => Promise<boolean>, intervalMs = 750) {
  const controller = new AbortController();
  let checking = false;
  const poll = async () => {
    if (checking || controller.signal.aborted) return;
    checking = true;
    try {
      if (await check()) controller.abort(new Error("Build stopped."));
    } catch {
      // Fail closed: never save or start another provider when cancellation cannot be checked.
      controller.abort(new Error("Could not check build status."));
    } finally { checking = false; }
  };
  const timer = setInterval(() => { void poll(); }, intervalMs);
  return {
    signal: controller.signal,
    checkpoint: async () => { await poll(); controller.signal.throwIfAborted(); },
    close: () => clearInterval(timer),
  };
}