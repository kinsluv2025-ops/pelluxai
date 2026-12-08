import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function DomainRecordList({ records }: { records: Array<{ type: string; name: string; value: string }> }) {
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Copied");
    } catch {
      toast.error("Could not copy. Select and copy the value manually.");
    }
  }
  return <div className="min-w-0 divide-y divide-border">
    {records.map(record => <div key={`${record.type}:${record.name}:${record.value}`} className="space-y-2 py-3">
      <span className="font-medium">{record.type}</span>
      {([{ label: "Name / Host", value: record.name }, { label: "Value / Answer", value: record.value }]).map(field =>
        <div key={field.label} className="grid min-w-0 grid-cols-[minmax(0,1fr)_2rem] items-start gap-2">
          <div className="min-w-0"><p className="text-muted-foreground">{field.label}</p><p className="select-text break-all font-mono">{field.value}</p></div>
          <Button type="button" variant="ghost" size="icon" className="size-8" title={`Copy ${field.label.toLowerCase()}`} aria-label={`Copy ${field.label.toLowerCase()} for ${record.name}`} onClick={() => void copy(field.value)}><Copy className="size-3.5" /></Button>
        </div>)}
    </div>)}
  </div>;
}