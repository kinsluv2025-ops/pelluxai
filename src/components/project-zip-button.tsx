import { useState } from "react";
import JSZip from "jszip";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

type ProjectFile = { path: string; content: string | null };

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Bundles every project file into a .zip in the browser. */
export function ProjectZipButton({ name, files }: { name: string; files: ProjectFile[] }) {
  const [busy, setBusy] = useState(false);
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project";
  return (
    <Button
      size="icon"
      variant="outline"
      aria-label="Download ZIP"
      title="Download ZIP"
      disabled={busy || !files.length}
      onClick={async () => {
        setBusy(true);
        try {
          const zip = new JSZip();
          for (const f of files) zip.file(f.path.replace(/^\/+/, ""), f.content ?? "");
          const blob = await zip.generateAsync({ type: "blob" });
          downloadBlob(blob, `${slug}.zip`);
        } catch {
          toast.error("Could not create the ZIP file.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <Download className={busy ? "size-4 animate-pulse" : "size-4"} />
    </Button>
  );
}
