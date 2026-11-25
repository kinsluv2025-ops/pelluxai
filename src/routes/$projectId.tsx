import { createFileRoute, notFound, redirect } from "@tanstack/react-router";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Bare project-ID links (pelluxai.com/<project-id>) open that project's editor on Pellux AI.
export const Route = createFileRoute("/$projectId")({
  beforeLoad: ({ params }) => {
    if (!UUID.test(params.projectId)) throw notFound();
    throw redirect({ to: "/build/$id", params: { id: params.projectId.toLowerCase() }, replace: true, statusCode: 301 });
  },
});
