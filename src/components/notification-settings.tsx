import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { getSoundPrefs, setSoundPrefs, playSound, SOUND_STYLES, type SoundPrefs } from "@/lib/sound-effects";

const GROUPS = [
  {
    title: "In-app",
    items: [
      { key: "in_app", label: "Notification bell", desc: "Show alerts in the bell menu." },
      { key: "toasts", label: "Pop-up messages", desc: "Show short pop-ups while you work." },
      { key: "notify_publish", label: "Project published", desc: "When a project goes live." },
      { key: "notify_domains", label: "Domain connected", desc: "When a custom domain starts working." },
    ],
  },
  {
    title: "Email",
    items: [
      { key: "email_builds", label: "Build updates", desc: "When AI builds and fixes finish." },
      { key: "email_publish", label: "Publishing", desc: "When a project or domain goes live." },
      { key: "email_credits", label: "Credit alerts", desc: "When your credits run low." },
      { key: "email_security", label: "Security alerts", desc: "When a check finds a problem." },
      { key: "email_product", label: "Product news", desc: "New features and AI models." },
    ],
  },
] as const;

type Prefs = Record<string, boolean>;
const DEFAULTS: Prefs = {
  in_app: true, toasts: true, notify_publish: true, notify_domains: true,
  email_builds: true, email_publish: true, email_credits: true, email_security: true, email_product: false,
};

export function NotificationSettings() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["notification-prefs"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("notification_preferences").select("*").maybeSingle();
      return { ...DEFAULTS, ...(data ?? {}) } as Prefs;
    },
  });
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (q.data) setPrefs(q.data); }, [q.data]);
  const [sound, setSound] = useState<SoundPrefs | null>(null);
  useEffect(() => { setSound(getSoundPrefs()); }, []);
  const updateSound = (patch: Partial<SoundPrefs>) => setSound((s) => { const n = { ...(s ?? getSoundPrefs()), ...patch }; setSoundPrefs(n); return n; });

  async function save() {
    setSaving(true);
    const { data: u } = await supabase.auth.getUser();
    const row: Prefs & { user_id?: string; updated_at?: string } = {};
    for (const k of Object.keys(DEFAULTS)) row[k] = Boolean(prefs[k]);
    const { error } = await (supabase as any)
      .from("notification_preferences")
      .upsert({ ...row, user_id: u.user?.id, updated_at: new Date().toISOString() });
    setSaving(false);
    if (error) { toast.error("Could not save notification settings."); return; }
    toast.success("Notification settings saved");
    await qc.invalidateQueries({ queryKey: ["notification-prefs"] });
  }

  return (
    <section id="notifications" className="space-y-4 rounded-xl border border-border bg-card p-4">
      <h2 className="text-sm font-medium">Notifications</h2>
      {GROUPS.map((g) => (
        <div key={g.title} className="space-y-2">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">{g.title}</p>
          {g.items.map((it) => (
            <label key={it.key} className="flex items-center justify-between gap-3 rounded-md border border-border p-3">
              <span>
                <span className="block text-sm">{it.label}</span>
                <span className="block text-xs text-muted-foreground">{it.desc}</span>
              </span>
              <Switch checked={Boolean(prefs[it.key])} onCheckedChange={(v) => setPrefs((p) => ({ ...p, [it.key]: v }))} />
            </label>
          ))}
        </div>
      ))}
      {sound && (
        <div className="space-y-2">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Sounds</p>
          <label className="flex items-center justify-between gap-3 rounded-md border border-border p-3">
            <span>
              <span className="block text-sm">Notification sounds</span>
              <span className="block text-xs text-muted-foreground">Play a sound when builds finish and AI replies.</span>
            </span>
            <Switch checked={sound.enabled} onCheckedChange={(v) => updateSound({ enabled: v })} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            {SOUND_STYLES.map((st) => (
              <Button key={st.id} type="button" variant={sound.style === st.id ? "default" : "outline"} size="sm"
                onClick={() => { updateSound({ style: st.id }); playSound("success", { style: st.id, enabled: true }); }}>
                ▶ {st.label}
              </Button>
            ))}
          </div>
          <label className="flex items-center gap-3 text-sm">
            Volume
            <input type="range" min={0.05} max={1} step={0.05} value={sound.volume} className="flex-1 accent-primary"
              onChange={(e) => updateSound({ volume: Number(e.target.value) })}
              onMouseUp={() => playSound("success", { enabled: true })} onTouchEnd={() => playSound("success", { enabled: true })} />
          </label>
        </div>
      )}
      <Button onClick={save} disabled={saving}>Save notification settings</Button>
    </section>
  );
}
