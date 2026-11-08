import { cn } from "@/lib/utils";

export function ProjectIcon({ name, iconUrl, className }: { name: string; iconUrl?: string | null | undefined; className?: string | undefined }) {
  return iconUrl ? (
    <img src={iconUrl} alt={`${name} icon`} className={cn("size-10 shrink-0 rounded-lg object-cover", className)} />
  ) : (
    <div className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 font-semibold text-primary", className)}>
      {name.slice(0, 1).toUpperCase()}
    </div>
  );
}

/** Shrinks an image file to a square 256px WebP data URL so it stays small. */
export async function imageFileToIcon(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
  const bitmap = await createImageBitmap(file);
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const side = Math.min(bitmap.width, bitmap.height);
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  return canvas.toDataURL("image/webp", 0.85);
}
