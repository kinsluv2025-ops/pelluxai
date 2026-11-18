import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Bell, CheckCheck } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type Note = { id: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string };

export function NotificationsBell() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["notifications"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("notifications")
        .select("id,title,body,link,read_at,created_at")
        .order("created_at", { ascending: false })
        .limit(30);
      return (data ?? []) as Note[];
    },
  });
  const notes = q.data ?? [];
  const unread = notes.filter((n) => !n.read_at).length;

  async function markAll() {
    await (supabase as any).from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
    await qc.invalidateQueries({ queryKey: ["notifications"] });
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`}>
          <Bell className="size-4" />
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-primary px-1 text-[10px] leading-4 text-primary-foreground">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        <div className="flex items-center justify-between border-b border-border px-3 py-2">
          <p className="text-sm font-medium">Notifications</p>
          <div className="flex items-center gap-1">
            {unread > 0 && (
              <Button size="sm" variant="ghost" onClick={markAll}>
                <CheckCheck className="size-3.5" /> Mark all read
              </Button>
            )}
            <Button size="sm" variant="ghost" asChild>
              <Link to="/settings" hash="notifications">Settings</Link>
            </Button>
          </div>
        </div>
        <ul className="max-h-96 overflow-y-auto">
          {notes.length === 0 && <li className="p-4 text-center text-xs text-muted-foreground">You're all caught up.</li>}
          {notes.map((n) => (
            <li key={n.id} className={`border-b border-border px-3 py-2 text-sm last:border-0 ${n.read_at ? "opacity-70" : ""}`}>
              {n.link ? (
                <a href={n.link} className="block hover:text-primary">
                  <NoteBody n={n} />
                </a>
              ) : (
                <NoteBody n={n} />
              )}
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function NoteBody({ n }: { n: Note }) {
  return (
    <>
      <p className="flex items-center gap-2 font-medium">
        {!n.read_at && <span className="size-1.5 rounded-full bg-primary" aria-hidden />}
        {n.title}
      </p>
      {n.body && <p className="text-xs text-muted-foreground">{n.body}</p>}
      <p className="mt-0.5 text-[10px] text-muted-foreground">{new Date(n.created_at).toLocaleString()}</p>
    </>
  );
}
