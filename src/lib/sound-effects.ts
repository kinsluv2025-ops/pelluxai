// Notification sounds made with the browser's Web Audio API (no audio files to load).
export type SoundStyle = "chime" | "pop" | "bell" | "marimba";
export const SOUND_STYLES: { id: SoundStyle; label: string }[] = [
  { id: "chime", label: "Modern chime" },
  { id: "pop", label: "Soft pop" },
  { id: "bell", label: "Classic bell" },
  { id: "marimba", label: "Marimba" },
];
const KEY = "pellux-sound-prefs";
export type SoundPrefs = { enabled: boolean; style: SoundStyle; volume: number };
const DEFAULT: SoundPrefs = { enabled: true, style: "chime", volume: 0.6 };

export function getSoundPrefs(): SoundPrefs {
  try { return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return DEFAULT; }
}
export function setSoundPrefs(p: SoundPrefs) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage blocked */ }
}

let ctx: AudioContext | null = null;
function tone(c: AudioContext, freq: number, start: number, dur: number, vol: number, type: OscillatorType = "sine") {
  const o = c.createOscillator(); const g = c.createGain();
  o.type = type; o.frequency.value = freq;
  const t = c.currentTime + start;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.05);
}

export function playSound(kind: "success" | "error" = "success", override?: Partial<SoundPrefs>) {
  if (typeof window === "undefined") return;
  const p = { ...getSoundPrefs(), ...override };
  if (!p.enabled && !override) return;
  try {
    ctx ??= new (window.AudioContext || (window as any).webkitAudioContext)();
    void ctx.resume();
    const v = Math.max(0.01, Math.min(1, p.volume)) * 0.3;
    if (kind === "error") { tone(ctx, 330, 0, 0.25, v, "triangle"); tone(ctx, 247, 0.18, 0.35, v, "triangle"); return; }
    switch (p.style) {
      case "pop": tone(ctx, 900, 0, 0.12, v); tone(ctx, 1400, 0.05, 0.1, v * 0.6); break;
      case "bell": tone(ctx, 1318, 0, 1.2, v); tone(ctx, 2636, 0, 0.6, v * 0.3); break;
      case "marimba": [523, 659, 784].forEach((f, i) => tone(ctx!, f, i * 0.09, 0.4, v, "triangle")); break;
      default: tone(ctx, 880, 0, 0.35, v); tone(ctx, 1318, 0.12, 0.5, v);
    }
  } catch { /* audio unavailable */ }
}
