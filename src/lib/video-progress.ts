export const CHAT_VIDEO_MODEL = 'xai/grok-imagine-video-1.5';

/** Finished saved videos must not be overwritten by a later provider poll. */
export function isVideoSettled(status: string | null | undefined) {
  return status === 'completed' || status === 'failed';
}

/** A temporary status-read failure must not strand an otherwise running job. */
export function videoPollInterval(status: string | null | undefined) {
  return isVideoSettled(status) ? false : 8000;
}