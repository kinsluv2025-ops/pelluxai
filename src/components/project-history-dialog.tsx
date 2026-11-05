import { History, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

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
}: {
  versions: Version[];
  restoring: boolean;
  onRestore: (id: string) => void;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <History className="size-3.5" /> History{versions.length ? ` (${versions.length})` : ""}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Version history</DialogTitle>
        </DialogHeader>
        {versions.length ? (
          <ol className="relative space-y-3 border-l border-border pl-4">
            {versions.map((v, i) => (
              <li key={v.id} className="rounded-lg border border-border bg-card p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">
                    v{v.version_number}
                    {i === 0 && (
                      <span className="ml-2 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] text-primary">Latest</span>
                    )}
                  </span>
                  <span className="text-xs text-muted-foreground">{ago(v.created_at)}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{v.description ?? "Snapshot"}</p>
                <Button
                  size="sm"
                  variant="ghost"
                  className="mt-2 h-7 px-2 text-xs"
                  disabled={restoring}
                  onClick={() => {
                    if (window.confirm(`Restore v${v.version_number}? Current files will be replaced (saved as a new version first).`))
                      onRestore(v.id);
                  }}
                >
                  <RotateCcw className="size-3.5" /> Restore
                </Button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">No versions yet. Each build saves one automatically.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
