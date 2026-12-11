import { createFileRoute } from "@tanstack/react-router";
import { handleVibeSaveFile } from "@/lib/vibesave-file.server";

export const Route = createFileRoute("/api/public/vibesave-file")({
  server: { handlers: { GET: ({ request }) => handleVibeSaveFile(request) } },
});