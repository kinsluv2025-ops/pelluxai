import logoAsset from "@/assets/pellux-ai-logo.png.asset.json";
import markAsset from "@/assets/pellux-ai-mark.png.asset.json";
import { cn } from "@/lib/utils";

export function BrandLogo({
  className,
  imageClassName,
  compact = false,
}: {
  className?: string;
  imageClassName?: string;
  compact?: boolean;
}) {
  return (
    <span className={cn("inline-flex shrink-0 items-center", className)}>
      <img
        src={compact ? markAsset.url : logoAsset.url}
        alt="Pellux AI"
        className={cn(compact ? "size-8 object-contain" : "h-10 w-auto object-contain", imageClassName)}
      />
    </span>
  );
}