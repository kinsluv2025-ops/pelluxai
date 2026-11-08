import { useState } from "react";
import { History, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type Version = { id: string; version_number: number; description: string | null; created_at: string };

function ago(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 172800) return "yesterday";
  return new Date(iso).toLocaleDateString();
}

export function ProjectHistoryDialog({
  versions,
  restoring,
  onRestore,
  open: openProp,
  onOpenChange,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  versions: Version[];
  restoring: boolean;
  onRestore: (id: string) => void;
}) {
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (o: boolean) => { setOpenState(o); onOpenChange?.(o); };
  const [confirmId, setConfirmId] = useState<string | null>(null);

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setConfirmId(null); }}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="h-9 sm:h-8">
          <History className="size-4 sm:size-3.5" /> History{versions.length ? ` (${versions.length})` : ""}
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[85dvh] w-[calc(100vw-1.5rem)] max-w-lg flex-col gap-0 p-0">
        <DialogHeader className="border-b border-border px-4 py-3 text-left">
          <DialogTitle>Version history</DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 [-webkit-overflow-scrolling:touch]">
          {versions.length ? (
            <ol className="space-y-2">
              {versions.map((v, i) => {
                const confirming = confirmId === v.id;
                return (
                  <li
                    key={v.id}
                    className={cn("rounded-lg border bg-card p-3", confirming ? "border-primary" : "border-border")}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">
                        v{v.version_number}
                        {i === 0 && (
                          <span className="ml-2 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] text-primary">Latest</span>
                        )}
                      </span>
                      <span className="text-xs text-muted-foreground">{ago(v.created_at)}</span>
                    </div>
                    <p className="mt-1 line-clamp-2 break-words text-xs text-muted-foreground">{v.description ?? "Snapshot"}</p>
                    {confirming ? (
                      <div className="mt-2 space-y-2">
                        <p className="text-xs">Replace current files with v{v.version_number}? Your current work is saved as a new version first.</p>
                        <div className="grid grid-cols-2 gap-2">
                          <Button variant="outline" className="h-11" onClick={() => setConfirmId(null)}>
                            Cancel
                          </Button>
                          <Button
                            className="h-11"
                            disabled={restoring}
                            onClick={() => {
                              onRestore(v.id);
                              setConfirmId(null);
                              setOpen(false);
                            }}
                          >
                            <RotateCcw className="size-4" /> Restore
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <Button
                        variant="outline"
                        className="mt-2 h-11 w-full sm:h-9 sm:w-auto"
                        disabled={restoring}
                        onClick={() => setConfirmId(v.id)}
                      >
                        <RotateCcw className="size-4" /> Restore this version
                      </Button>
                    )}
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="p-2 text-sm text-muted-foreground">No versions yet. Each build saves one automatically.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
