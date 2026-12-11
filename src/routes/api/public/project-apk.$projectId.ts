import { createFileRoute } from "@tanstack/react-router";
import { handleApk } from "@/lib/vibesave-apk.server";

export const Route = createFileRoute("/api/public/project-apk/$projectId")({
  server: { handlers: {
    GET: ({ request, params }) => handleApk(request, params.projectId),
    POST: ({ request, params }) => handleApk(request, params.projectId),
    DELETE: ({ request, params }) => handleApk(request, params.projectId),
    OPTIONS: ({ request, params }) => handleApk(request, params.projectId),
  } },
});