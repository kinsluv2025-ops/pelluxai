/** Longest single clip each video model can make, in seconds. */
export function maxClipSeconds(model: string | undefined): number {
  return model?.startsWith("xai/") ? 15 : 10;
}

/** Splits a requested length into back-to-back clips the model can make. */
export function planClips(totalSeconds: number, model: string | undefined): number[] {
  const max = maxClipSeconds(model);
  const total = Math.max(1, Math.round(totalSeconds));
  const count = Math.ceil(total / max);
  const base = Math.floor(total / count);
  const extra = total - base * count;
  return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0));
}

/** Credits a video of this length costs: one video price per clip. */
export function videoCreditCost(totalSeconds: number, model: string | undefined, perClip: number): number {
  return planClips(totalSeconds, model).length * perClip;
}

export const DURATION_CHOICES = [5, 8, 10, 15, 30, 60, 120, 180, 300];

export function durationLabel(seconds: number): string {
  if (seconds < 60) return `${seconds} sec`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s ? `${m} min ${s} sec` : `${m} min`;
}
