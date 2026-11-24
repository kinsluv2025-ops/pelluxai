import { createFileRoute, redirect } from "@tanstack/react-router";

// Keep old project links usable without duplicating the editor or its access rules.
export const Route = createFileRoute("/projects/$id")({
  beforeLoad: ({ params, location }) => {
    throw redirect({
      to: "/build/$id",
      params: { id: params.id },
      search: location.search,
      hash: location.hash,
      replace: true,
      statusCode: 301,
    });
  },
});