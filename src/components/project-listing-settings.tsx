import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Loader2, Store, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  getProjectListing,
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_CURRENCIES,
  saveProjectListing,
  transferProject,
} from "@/lib/marketplace.functions";

function TransferProject({ projectId }: { projectId: string }) {
  const [email, setEmail] = useState("");
  const [confirm, setConfirm] = useState("");
  const transfer = useMutation({
    mutationFn: () => transferProject({ data: { projectId, email } }),
    onSuccess: () => {
      toast.success(`Project transferred to ${email}`);
      window.location.href = "/projects";
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Transfer failed."),
  });
  return (
    <div className="space-y-2 rounded-md border border-destructive/40 p-3">
      <p className="font-medium">Transfer ownership</p>
      <p className="text-xs text-muted-foreground">
        Only you can open and edit this project. After you agree a deal, hand it to the buyer's Pellux account. You lose access and it leaves the Marketplace.
      </p>
      <Input type="email" placeholder="buyer@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />
      <Input placeholder='Type "TRANSFER" to confirm' value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      <Button
        variant="destructive"
        className="w-full"
        disabled={transfer.isPending || confirm !== "TRANSFER" || !email.includes("@")}
        onClick={() => transfer.mutate()}
      >
        {transfer.isPending && <Loader2 className="mr-2 size-4 animate-spin" />}Transfer project
      </Button>
    </div>
  );
}

/** Resize an uploaded image in the browser so it is stored small. */
async function resizeImage(file: File, maxW: number, maxH: number): Promise<string> {
  if (file.type === "image/svg+xml") {
    if (file.size > 300_000) throw new Error("SVG is too large (max 300 KB).");
    return await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = () => rej(new Error("Could not read file."));
      r.readAsDataURL(file);
    });
  }
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxW / bitmap.width, maxH / bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL(file.type === "image/png" ? "image/png" : "image/webp", 0.85);
}

function ImageSlot({
  label,
  hint,
  value,
  onChange,
  max,
  aspect,
}: {
  label: string;
  hint: string;
  value: string | null;
  onChange: (v: string | null) => void;
  max: [number, number];
  aspect: string;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground">{hint}</span>
      </div>
      <div className={`relative overflow-hidden rounded-md border border-dashed border-border bg-muted/30 ${aspect}`}>
        {value ? (
          <>
            <img src={value} alt={label} className="h-full w-full object-contain" />
            <button
              type="button"
              aria-label={`Remove ${label}`}
              onClick={() => onChange(null)}
              className="absolute right-1 top-1 rounded-full bg-background/80 p-1 hover:bg-background"
            >
              <X className="size-3" />
            </button>
          </>
        ) : (
          <label className="flex h-full w-full cursor-pointer flex-col items-center justify-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ImagePlus className="size-5" />
            Upload
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                try {
                  onChange(await resizeImage(f, max[0], max[1]));
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Could not load image.");
                }
              }}
            />
          </label>
        )}
      </div>
    </div>
  );
}

export function ProjectListingSettings({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const listing = useQuery({
    queryKey: ["project-listing", projectId],
    queryFn: () => getProjectListing({ data: { projectId } }),
  });
  const [icon, setIcon] = useState<string | null>(null);
  const [logo, setLogo] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [listed, setListed] = useState(false);
  const [category, setCategory] = useState<string>("");
  const [tags, setTags] = useState("");
  const [content, setContent] = useState("");
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState<string>("USD");
  const [contact, setContact] = useState("");

  useEffect(() => {
    const d = listing.data;
    if (!d) return;
    setIcon(d.iconUrl);
    setLogo(d.logoUrl);
    setBanner(d.bannerUrl);
    setListed(d.inMarketplace);
    setCategory(d.category ?? "");
    setTags(d.tags.join(", "));
    setContent(d.content);
    setPrice(d.priceCents === null ? "" : String(d.priceCents / 100));
    setCurrency(d.currency);
    setContact(d.contact);
  }, [listing.data]);

  const save = useMutation({
    mutationFn: () => {
      const p = price.trim() === "" ? null : Math.round(Number(price) * 100);
      if (p !== null && (!Number.isFinite(p) || p < 0)) throw new Error("Enter a valid price.");
      return saveProjectListing({
        data: {
          projectId,
          iconUrl: icon,
          logoUrl: logo,
          bannerUrl: banner,
          inMarketplace: listed,
          category: (category || null) as (typeof MARKETPLACE_CATEGORIES)[number] | null,
          tags: tags.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 8),
          content,
          priceCents: p,
          currency: currency as (typeof MARKETPLACE_CURRENCIES)[number],
          contact,
        },
      });
    },
    onSuccess: async () => {
      toast.success(listed ? "Saved — your project is in the Marketplace" : "Saved");
      await qc.invalidateQueries({ queryKey: ["project-listing", projectId] });
      await qc.invalidateQueries({ queryKey: ["marketplace"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save."),
  });

  if (listing.isLoading) return <Loader2 className="mx-auto my-6 size-5 animate-spin" />;

  return (
    <div className="space-y-4 text-sm">
      <div className="grid grid-cols-[96px_1fr] gap-3">
        <ImageSlot label="Icon" hint="512×512" value={icon} onChange={setIcon} max={[512, 512]} aspect="aspect-square" />
        <ImageSlot label="Logo" hint="wide, 800px" value={logo} onChange={setLogo} max={[800, 300]} aspect="h-24" />
      </div>
      <ImageSlot label="Banner" hint="1200×630" value={banner} onChange={setBanner} max={[1200, 630]} aspect="aspect-[1200/630]" />

      <div className="space-y-1">
        <span className="text-xs font-medium">Category</span>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
        >
          <option value="">Choose a category</option>
          {MARKETPLACE_CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <span className="text-xs font-medium">Tags (comma separated, up to 8)</span>
        <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="trading, dashboard, react" />
      </div>
      <div className="space-y-1">
        <span className="text-xs font-medium">Content information</span>
        <Textarea
          rows={6}
          value={content}
          maxLength={10000}
          onChange={(e) => setContent(e.target.value)}
          placeholder="What it does, key features, how to use it, links…"
        />
      </div>

      <div className="space-y-1">
        <span className="text-xs font-medium">Price (leave empty for no price, 0 for free)</span>
        <div className="flex gap-2">
          <Input type="number" min={0} step="0.01" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="e.g. 250" />
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            className="h-9 w-28 rounded-md border border-input bg-background px-2 text-sm"
          >
            {MARKETPLACE_CURRENCIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="space-y-1">
        <span className="text-xs font-medium">How buyers contact you</span>
        <Input value={contact} maxLength={200} onChange={(e) => setContact(e.target.value)} placeholder="Email, WhatsApp, Telegram…" />
      </div>

      <div className="flex items-center justify-between rounded-md border border-border p-3">
        <div className="flex items-start gap-2">
          <Store className="mt-0.5 size-4 text-primary" />
          <div>
            <p className="font-medium">Show in Marketplace</p>
            <p className="text-xs text-muted-foreground">
              {listing.data?.isPublished ? "Anyone can discover and open it." : "Publish the project first."}
            </p>
          </div>
        </div>
        <Switch checked={listed} onCheckedChange={setListed} disabled={!listing.data?.isPublished && !listed} />
      </div>

      <Button className="w-full" onClick={() => save.mutate()} disabled={save.isPending}>
        {save.isPending && <Loader2 className="mr-2 size-4 animate-spin" />}Save listing
      </Button>

      <TransferProject projectId={projectId} />
    </div>
  );
}
