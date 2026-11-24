import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Cloud, Link2, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { connectCloudBackend, getCloudBackend, provisionCloudBackend } from "@/lib/cloud-backend.functions";
import { cloudConnectionSchema } from "@/lib/cloud-connection";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** On-demand backend: only created when the owner asks for it. */
export function CloudBackendButton({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [region, setRegion] = useState<"americas" | "emea" | "apac">("emea");
  const [url, setUrl] = useState("");
  const [key, setKey] = useState("");
  const [validationError, setValidationError] = useState("");
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["cloud-backend", projectId] });
    qc.invalidateQueries({ queryKey: ["project", projectId] });
  };
  const info = useQuery({
    queryKey: ["cloud-backend", projectId],
    queryFn: () => getCloudBackend({ data: { projectId } }),
    enabled: open,
    refetchInterval: (q) => (q.state.data?.status === "starting" ? 8000 : false),
  });
  const create = useMutation({
    mutationFn: () => provisionCloudBackend({ data: { projectId, region } }),
    onSuccess: () => { toast.success("Cloud is starting (1–2 minutes)"); refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not start backend"),
  });
  const connect = useMutation({
    mutationFn: (data: { projectId: string; url: string; key: string }) => connectCloudBackend({ data }),
    onSuccess: () => { setKey(""); setUrl(""); toast.success("Cloud account connected"); refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not connect cloud account"),
  });
  const s = info.data?.status;
  return (
    <Dialog open={open} onOpenChange={(value) => { setOpen(value); if (!value) { setKey(""); setValidationError(""); } }}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2"><Cloud className="h-4 w-4" /> Cloud backend</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Cloud backend</DialogTitle>
          <DialogDescription>Connect this app to cloud sign-in, saved data and file storage.</DialogDescription>
        </DialogHeader>
        {info.isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
        {info.isError && <div className="space-y-3"><p className="text-sm text-destructive">Could not load your cloud connection.</p><Button variant="outline" onClick={() => info.refetch()}><RefreshCw className="size-4" /> Retry</Button></div>}
        {s === "none" && (
          <Tabs defaultValue="pellux">
            <TabsList className="w-full"><TabsTrigger value="pellux" className="flex-1">Pellux Cloud</TabsTrigger><TabsTrigger value="existing" className="flex-1">Connect existing</TabsTrigger></TabsList>
            <TabsContent value="pellux" className="space-y-4 pt-3">
              <Label htmlFor="cloud-region">Region</Label>
              <Select value={region} onValueChange={(value) => { if (value === "americas" || value === "emea" || value === "apac") setRegion(value); }}>
                <SelectTrigger id="cloud-region"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="emea">Europe, Middle East & Africa</SelectItem><SelectItem value="americas">Americas</SelectItem><SelectItem value="apac">Asia Pacific</SelectItem></SelectContent>
              </Select>
              {info.data?.configured ? <Button onClick={() => create.mutate()} disabled={create.isPending || connect.isPending}>{create.isPending ? <Loader2 className="size-4 animate-spin" /> : <Cloud className="size-4" />} Enable cloud</Button> : <p className="text-sm text-muted-foreground">Pellux Cloud setup isn't enabled yet. You can connect an existing cloud account instead.</p>}
            </TabsContent>
            <TabsContent value="existing" className="pt-3">
              <form className="space-y-4" onSubmit={(event) => {
                event.preventDefault();
                const parsed = cloudConnectionSchema.safeParse({ projectId, url, key });
                if (!parsed.success) { setValidationError(parsed.error.issues[0]?.message ?? "Check your connection details."); return; }
                setValidationError(""); connect.mutate(parsed.data);
              }}>
                <div className="space-y-2"><Label htmlFor="cloud-url">Cloud project address</Label><Input id="cloud-url" type="url" autoComplete="off" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={200} required /></div>
                <div className="space-y-2"><Label htmlFor="cloud-public-key">Publishable public key</Label><Input id="cloud-public-key" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} maxLength={4096} required /></div>
                {validationError && <p role="alert" className="text-sm text-destructive">{validationError}</p>}
                <Button type="submit" disabled={connect.isPending || create.isPending}>{connect.isPending ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />} Connect cloud</Button>
              </form>
            </TabsContent>
          </Tabs>
        )}
        {s === "starting" && <p className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> Starting your backend… this takes 1–2 minutes.</p>}
        {s === "ready" && <p className="text-sm">{"shared" in (info.data ?? {}) ? "Pellux Cloud is active for sign-up, sign-in and saved download history." : "Cloud account connected."}</p>}
        {!info.isLoading && !info.isError && !("shared" in (info.data ?? {})) && <p className="text-sm text-muted-foreground">Connecting cloud does not move existing accounts or replace a local server. Imported apps need their sign-in and saved data connected separately.</p>}
      </DialogContent>
    </Dialog>
  );
}
