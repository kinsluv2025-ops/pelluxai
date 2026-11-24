export const CHAT_VIDEO_MODEL = 'xai/grok-imagine-video-1.5';

/** Finished saved videos must not be overwritten by a later provider poll. */
export function isVideoSettled(status: string | null | undefined) {
  return status === 'completed' || status === 'failed';
}

/** A temporary status-read failure must not strand an otherwise running job. */
export function videoPollInterval(status: string | null | undefined) {
  return isVideoSettled(status) ? false : 8000;
}

/** Lists, realtime refreshes and cards must not form a status-write loop. */
export function shouldPollVideo(metadata: unknown, now = Date.now()) {
  if (!metadata || typeof metadata !== 'object' || !('lastCheckedAt' in metadata)) return true;
  const time = typeof metadata.lastCheckedAt === 'string' ? Date.parse(metadata.lastCheckedAt) : NaN;
  return !Number.isFinite(time) || now - time >= 8000;
}

/** Synchronous guard: a second event before React rerenders cannot start again. */
export function createVideoStartGuard() {
  let running = false;
  return {
    begin() { if (running) return false; running = true; return true; },
    finish() { running = false; },
  };
}

/** A long video must never skip a missing earlier part. */
export function playableVideoParts<T extends { status: string; output_url: string | null; metadata: unknown }>(parts: T[]) {
  const number = (part: T) => part.metadata && typeof part.metadata === 'object' && 'part' in part.metadata ? Number(part.metadata.part) : 0;
  const sorted = [...parts].sort((a, b) => number(a) - number(b));
  const ready: Array<T & { output_url: string }> = [];
  for (const part of sorted) {
    if (number(part) !== ready.length + 1 || part.status !== 'completed' || !part.output_url) break;
    ready.push({ ...part, output_url: part.output_url });
  }
  return ready;
}